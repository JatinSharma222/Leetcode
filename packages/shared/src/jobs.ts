import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "./languages";

/**
 * Judge queue contract between the API (producer) and the worker (consumer).
 *
 * All jobs go through one FIFO list so runs and submissions are served in
 * arrival order. Workers atomically move a job into JOB_PROCESSING_QUEUE
 * and hold a lease while running it; jobs whose lease lapses are requeued.
 */
export const JOB_QUEUE = "judge:jobs";
export const JOB_PROCESSING_QUEUE = "judge:jobs:processing";
export const jobLeaseKey = (jobId: string) => `judge:lease:${jobId}`;

/** Pre-unification queue names, drained into JOB_QUEUE at worker startup. */
export const LEGACY_QUEUES = { run: "run_requests", submission: "problems" } as const;

export const submissionEventsChannel = (submissionId: string) => `submission_events:${submissionId}`;
export const runResultChannel = (runId: string) => `run_results:${runId}`;

const languageSchema = z.enum(SUPPORTED_LANGUAGES);

export const submissionJobSchema = z.object({
  type: z.literal("submission"),
  submissionId: z.string(),
  userId: z.string(),
  questionId: z.string(),
  code: z.string(),
  language: languageSchema,
  attempt: z.number().int().nonnegative().default(0),
});
export type SubmissionJob = z.infer<typeof submissionJobSchema>;

export const runJobSchema = z.object({
  type: z.literal("run"),
  runId: z.string(),
  userId: z.string(),
  questionId: z.string(),
  code: z.string(),
  language: languageSchema,
  customTestCases: z.array(z.string()).default([]),
  enqueuedAt: z.number(),
});
export type RunJob = z.infer<typeof runJobSchema>;

export const judgeJobSchema = z.discriminatedUnion("type", [submissionJobSchema, runJobSchema]);
export type JudgeJob = z.infer<typeof judgeJobSchema>;

export function jobId(job: JudgeJob): string {
  return job.type === "submission" ? `submission:${job.submissionId}` : `run:${job.runId}`;
}

/** How long the API waits for a run result before giving up. */
export const RUN_RESULT_TIMEOUT_MS = 15_000;
/** Submissions are retried this many times after a worker dies mid-job. */
export const MAX_SUBMISSION_ATTEMPTS = 2;
