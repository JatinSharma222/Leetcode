import { prisma } from "@repo/db";
import { WORKER_CONCURRENCY } from "./src/config";
import { handleRunRequest } from "./src/handlers/run";
import { handleSubmission } from "./src/handlers/submission";
import { connectRedis, queueClient, resultClient } from "./src/redis";
import { verifyDockerEnvironment } from "./src/sandbox";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  connectRedis();
  await verifyDockerEnvironment();
  console.log("Worker started with Docker sandboxing enabled ✓");

  let shuttingDown = false;
  const activeJobs = new Set<Promise<void>>();

  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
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
    }

    let response: { key: string; element: string } | null = null;
    try {
      if (!queueClient.isOpen) {
        await sleep(1000);
        continue;
      }
      response = (await queueClient.brPop(["run_requests", "problems"], 5)) as {
        key: string;
        element: string;
      } | null;
    } catch (redisErr) {
      console.error("Error popping job from Redis:", redisErr);
      await sleep(1000);
      continue;
    }

    if (!response) continue;

    let job: any;
    try {
      job = JSON.parse(response.element);
    } catch (parseErr) {
      console.error("Failed to parse queue message JSON:", parseErr);
      continue;
    }

    const queue = response.key;
    const jobPromise = (async () => {
      try {
        if (queue === "run_requests") await handleRunRequest(job);
        else if (queue === "problems") await handleSubmission(job);
      } catch (jobErr) {
        console.error(`[Worker] Unhandled error processing job from ${queue}:`, jobErr);
      }
    })();

    activeJobs.add(jobPromise);
    jobPromise.finally(() => activeJobs.delete(jobPromise));
  }
}

main().catch((err) => {
  console.error("Fatal worker error:", err);
  process.exit(1);
});
