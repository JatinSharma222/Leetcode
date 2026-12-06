import { prisma } from "@repo/db";
import { RUN_RESULT_TIMEOUT_MS, type JudgeJob } from "@repo/shared";
import { WORKER_CONCURRENCY } from "./src/config";
import { handleRunRequest } from "./src/handlers/run";
import { handleSubmission } from "./src/handlers/submission";
import {
  acknowledge,
  claimJob,
  drainLegacyQueues,
  failStaleSubmissions,
  holdLease,
  returnJob,
  sweepAbandonedJobs,
} from "./src/queue";
import { connectRedis, queueClient, resultClient } from "./src/redis";
import { verifyDockerEnvironment } from "./src/sandbox";

const SWEEP_INTERVAL_MS = 15_000;
const STALE_CHECK_INTERVAL_MS = 5 * 60_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function processJob(raw: string, job: JudgeJob | null) {
  if (!job) {
    console.error("[Worker] Dropping malformed job:", raw.slice(0, 200));
    return acknowledge(raw);
  }

  // Skip runs the API has already given up waiting for
  if (job.type === "run" && Date.now() - job.enqueuedAt > RUN_RESULT_TIMEOUT_MS) {
    return acknowledge(raw);
  }

  const release = await holdLease(job);
  try {
    if (job.type === "run") await handleRunRequest(job);
    else await handleSubmission(job);
  } finally {
    await release();
    await acknowledge(raw);
  }
}

function startMaintenance() {
  const sweep = () => sweepAbandonedJobs().catch((err) => console.error("[Worker] Job sweep failed:", err));
  const stale = () => failStaleSubmissions().catch((err) => console.error("[Worker] Stale check failed:", err));
  stale();
  const timers = [setInterval(sweep, SWEEP_INTERVAL_MS), setInterval(stale, STALE_CHECK_INTERVAL_MS)];
  return () => timers.forEach(clearInterval);
}

async function main() {
  connectRedis();
  await verifyDockerEnvironment();
  while (!queueClient.isOpen || !resultClient.isOpen) await sleep(200);
  await drainLegacyQueues();
  const stopMaintenance = startMaintenance();
  console.log("Worker started with Docker sandboxing enabled ✓");

  let shuttingDown = false;
  const activeJobs = new Set<Promise<void>>();

  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    stopMaintenance();
    console.log(`\nWorker shutting down gracefully... Waiting for ${activeJobs.size} active jobs to finish.`);
    try {
      await Promise.all(activeJobs);
      if (queueClient.isOpen) await queueClient.disconnect();
      if (resultClient.isOpen) await resultClient.disconnect();
      await prisma.$disconnect();
    } catch {}
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  while (!shuttingDown) {
    if (activeJobs.size >= WORKER_CONCURRENCY) {
      await Promise.race(activeJobs);
      continue;
    }

    let claimed;
    try {
      if (!queueClient.isOpen) {
        await sleep(1000);
        continue;
      }
      claimed = await claimJob(5);
    } catch (redisErr) {
      console.error("[Worker] Error claiming job from Redis:", redisErr);
      await sleep(1000);
      continue;
    }
    if (!claimed) continue;
    if (shuttingDown) {
      await returnJob(claimed.raw).catch(() => {});
      break;
    }

    const jobPromise = processJob(claimed.raw, claimed.job).catch((err) => {
      console.error("[Worker] Unhandled error processing job:", err);
    });
    activeJobs.add(jobPromise);
    jobPromise.finally(() => activeJobs.delete(jobPromise));
  }
}

main().catch((err) => {
  console.error("Fatal worker error:", err);
  process.exit(1);
});
