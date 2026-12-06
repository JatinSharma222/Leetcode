import os from "os";
import { prisma } from "@repo/db";
import {
  JOB_PROCESSING_QUEUE,
  JOB_QUEUE,
  LEGACY_QUEUES,
  MAX_SUBMISSION_ATTEMPTS,
  jobId,
  jobLeaseKey,
  judgeJobSchema,
  submissionEventsChannel,
  type JudgeJob,
} from "@repo/shared";
import { queueClient, resultClient } from "./redis";

const WORKER_ID = `${os.hostname()}:${process.pid}`;
const LEASE_TTL_SECONDS = 30;
const LEASE_RENEW_MS = 10_000;
/** Submissions left in Processing longer than this are considered lost. */
const STALE_SUBMISSION_MS = 30 * 60_000;

export interface ClaimedJob {
  raw: string;
  job: JudgeJob | null;
}

function parseJob(raw: string): JudgeJob | null {
  try {
    const result = judgeJobSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/**
 * Blocks until a job is available, atomically moving it to the processing
 * list so it survives a worker crash.
 */
export async function claimJob(timeoutSeconds: number): Promise<ClaimedJob | null> {
  const raw = await queueClient.blMove(JOB_QUEUE, JOB_PROCESSING_QUEUE, "RIGHT", "LEFT", timeoutSeconds);
  if (!raw) return null;
  return { raw, job: parseJob(raw) };
}

/** Holds a renewable lease on a job; returns a function that releases it. */
export async function holdLease(job: JudgeJob): Promise<() => Promise<void>> {
  const key = jobLeaseKey(jobId(job));
  await resultClient.set(key, WORKER_ID, { EX: LEASE_TTL_SECONDS });
  const timer = setInterval(() => {
    resultClient.expire(key, LEASE_TTL_SECONDS).catch((err) => console.error("Failed to renew job lease:", err));
  }, LEASE_RENEW_MS);
  return async () => {
    clearInterval(timer);
    await resultClient.del(key);
  };
}

/** Removes a finished job from the processing list. */
export async function acknowledge(raw: string) {
  await resultClient.lRem(JOB_PROCESSING_QUEUE, 1, raw);
}

/** Puts a claimed but unstarted job back at the front of the queue. */
export async function returnJob(raw: string) {
  await resultClient.multi().lRem(JOB_PROCESSING_QUEUE, 1, raw).rPush(JOB_QUEUE, raw).exec();
}

async function failAbandonedSubmission(submissionId: string, output: string) {
  await prisma.submission.updateMany({
    where: { id: submissionId, status: "Processing" },
    data: { status: "InternalError", output },
  });
  await resultClient.publish(
    submissionEventsChannel(submissionId),
    JSON.stringify({ type: "completed", status: "InternalError", output, error: output }),
  );
}

/** Requeues (or gives up on) a job whose worker stopped renewing its lease. */
async function recoverJob(raw: string) {
  const removed = await resultClient.lRem(JOB_PROCESSING_QUEUE, 1, raw);
  if (removed === 0) return; // finished or recovered by another worker meanwhile

  const job = parseJob(raw);
  if (!job) {
    console.warn("[Queue] Dropped malformed job from processing list");
    return;
  }
  if (job.type === "run") return; // the API has already stopped waiting for it

  const attempt = job.attempt + 1;
  if (attempt >= MAX_SUBMISSION_ATTEMPTS) {
    console.warn(`[Queue] Giving up on submission ${job.submissionId} after ${attempt} attempts`);
    await failAbandonedSubmission(job.submissionId, "Evaluation was interrupted. Please submit again.");
    return;
  }
  console.warn(`[Queue] Requeuing abandoned submission ${job.submissionId} (attempt ${attempt + 1})`);
  // RPUSH puts it at the consuming end so it runs next
  await resultClient.rPush(JOB_QUEUE, JSON.stringify({ ...job, attempt }));
}

/**
 * Two-pass sweep: a job is only recovered if it had no lease on two
 * consecutive sweeps, which covers the gap between claiming and leasing.
 */
const suspects = new Set<string>();
export async function sweepAbandonedJobs() {
  const entries = await resultClient.lRange(JOB_PROCESSING_QUEUE, 0, -1);
  const seen = new Set<string>();

  for (const raw of entries) {
    seen.add(raw);
    const job = parseJob(raw);
    const leased = job ? (await resultClient.exists(jobLeaseKey(jobId(job)))) === 1 : false;
    if (leased) {
      suspects.delete(raw);
    } else if (suspects.has(raw)) {
      suspects.delete(raw);
      await recoverJob(raw);
    } else {
      suspects.add(raw);
    }
  }
  for (const raw of suspects) if (!seen.has(raw)) suspects.delete(raw);
}

/** Last-resort cleanup for submissions that never reached a queue or were lost before this fix. */
export async function failStaleSubmissions() {
  const stale = await prisma.submission.findMany({
    where: { status: "Processing", createdAt: { lt: new Date(Date.now() - STALE_SUBMISSION_MS) } },
    select: { id: true },
    take: 100,
  });
  for (const { id } of stale) {
    await failAbandonedSubmission(id, "Evaluation timed out. Please submit again.");
  }
  if (stale.length > 0) console.warn(`[Queue] Failed ${stale.length} stale Processing submission(s)`);
}

/** Moves jobs left on the pre-unification queues into the unified queue. */
export async function drainLegacyQueues() {
  let moved = 0;
  for (;;) {
    const raw = await resultClient.rPop(LEGACY_QUEUES.submission);
    if (!raw) break;
    try {
      const legacy = JSON.parse(raw);
      await resultClient.lPush(JOB_QUEUE, JSON.stringify({ type: "submission", attempt: 0, ...legacy }));
      moved++;
    } catch {}
  }
  // Legacy run requests are long past the API's wait window
  await resultClient.del(LEGACY_QUEUES.run);
  if (moved > 0) console.log(`[Queue] Migrated ${moved} submission(s) from legacy queue`);
}
