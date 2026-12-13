import type { Request, Response } from "express";
import { prisma, SubmissionStatus } from "@repo/db";

function isSubmissionStatus(value: string): value is SubmissionStatus {
  return (Object.values(SubmissionStatus) as string[]).includes(value);
}
import { getRedisClient } from "../lib/redis";
import { listen } from "../lib/pubsub";
import { computeUserStats } from "../lib/user-stats";
import {
  JOB_QUEUE,
  RUN_RESULT_TIMEOUT_MS,
  runCodeSchema,
  runResultChannel,
  submitCodeSchema,
  type RunJob,
  type SubmissionJob,
} from "@repo/shared";
import type { ZodError } from "zod";

function firstIssue(error: ZodError): string {
  return error.issues[0]?.message || "Invalid request";
}

export const getSubmissionById = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { id } = req.params;
    if (!id || typeof id !== "string") {
      return res.status(400).json({ message: "Submission ID is required" });
    }

    const submission = await prisma.submission.findUnique({
      where: { id },
      include: {
        question: {
          select: {
            id: true,
            title: true,
            difficulty: true,
          },
        },
        results: {
          include: {
            testCase: {
              select: {
                id: true,
                isSample: true,
                input: true,
                expectedOutput: true,
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!submission) {
      return res.status(404).json({ message: "Submission not found" });
    }

    if (submission.userId !== userId) {
      return res.status(403).json({ message: "Forbidden" });
    }

    // Only expose sample test case inputs and expected outputs.
    const safeSubmission = {
      ...submission,
      results: submission.results.map((result) => ({
        id: result.id,
        testCaseId: result.testCaseId,
        passed: result.passed,
        timedOut: result.timedOut,
        timeMs: result.timeMs,
        memoryKb: result.memoryKb,
        actualOutput: result.testCase.isSample ? result.actualOutput : null,
        testCase: result.testCase.isSample
          ? {
              id: result.testCase.id,
              isSample: true,
              input: result.testCase.input,
              expectedOutput: result.testCase.expectedOutput,
            }
          : {
              id: result.testCase.id,
              isSample: false,
            },
      })),
    };

    res.status(200).json({ submission: safeSubmission });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Internal server error" });
  }
};


export const getSubmissionStats = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    res.status(200).json({ stats: await computeUserStats(userId) });
  } catch (err) {
    console.error("getSubmissionStats error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
};


const STREAM_HEARTBEAT_MS = 15_000;
const STREAM_MAX_LIFETIME_MS = 5 * 60_000;

async function loadFinalizedEvent(id: string) {
  const submission = await prisma.submission.findUnique({
    where: { id },
    include: { results: { orderBy: { createdAt: "asc" } } },
  });
  if (!submission || submission.status === "Processing") return null;
  return {
    type: "completed",
    status: submission.status,
    passedCount: submission.passedCount,
    totalCount: submission.totalCount,
    output: submission.output,
    timeMs: submission.timeMs,
    memoryKb: submission.memoryKb,
    cases: submission.results.map((result) => ({
      passed: result.passed,
      timedOut: result.timedOut,
      timeMs: result.timeMs,
      memoryKb: result.memoryKb,
    })),
  };
}

/**
 * Server-Sent Events endpoint streaming live test-case progress for a
 * submission. Subscribes before reading the database so a completion that
 * lands in between is never missed.
 */
export const streamSubmissionProgress = async (req: Request, res: Response) => {
  let stopListening: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let lifetime: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    stopListening?.();
    if (heartbeat) clearInterval(heartbeat);
    if (lifetime) clearTimeout(lifetime);
    if (!res.writableEnded) res.end();
  };

  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { id } = req.params;
    if (!id || typeof id !== "string") {
      return res.status(400).json({ message: "Submission ID is required" });
    }

    const owner = await prisma.submission.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!owner) {
      return res.status(404).json({ message: "Submission not found" });
    }
    if (owner.userId !== userId) {
      return res.status(403).json({ message: "Forbidden" });
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    req.on("close", close);

    const send = (data: string) => {
      if (!closed) res.write(`data: ${data}\n\n`);
    };

    stopListening = await listen(`submission_events:${id}`, (message) => {
      send(message);
      try {
        if (JSON.parse(message).type === "completed") close();
      } catch {}
    });

    // The worker may have finished before the subscription became active.
    const finalized = await loadFinalizedEvent(id);
    if (finalized) {
      send(JSON.stringify(finalized));
      return close();
    }

    heartbeat = setInterval(() => {
      if (!closed) res.write(": ping\n\n");
    }, STREAM_HEARTBEAT_MS);
    // Clients fall back to polling when the stream ends without a result.
    lifetime = setTimeout(close, STREAM_MAX_LIFETIME_MS);
  } catch (err) {
    console.error("streamSubmissionProgress error:", err);
    if (!res.headersSent) {
      res.status(500).json({ message: "Internal server error" });
    } else {
      close();
    }
  }
};

export const getSubmissions = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const skip = (page - 1) * limit;

    const questionId = typeof req.query.questionId === "string" ? req.query.questionId : undefined;
    const status =
      typeof req.query.status === "string" && isSubmissionStatus(req.query.status)
        ? req.query.status
        : undefined;
    const language = typeof req.query.language === "string" ? req.query.language : undefined;
    const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

    const where: any = { userId };
    if (questionId) where.questionId = questionId;
    if (status) where.status = status;
    if (language) where.language = language;
    if (search) {
      where.question = { title: { contains: search, mode: "insensitive" } };
    }

    const [submissions, total] = await Promise.all([
      prisma.submission.findMany({
        where,
        include: {
          question: {
            select: {
              id: true,
              title: true,
              difficulty: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
        skip,
        take: limit,
      }),
      prisma.submission.count({ where }),
    ]);

    res.status(200).json({
      submissions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    console.error("getSubmissions error:", err);
    res.status(500).json({
      message: "Internal server error",
    });
  }
};

export const submitCode = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const parsed = submitCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: firstIssue(parsed.error) });
    }
    const { code, language, questionId } = parsed.data;

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { id: true },
    });

    if (!question) {
      return res.status(404).json({
        message: "Question not found",
      });
    }

    const submission = await prisma.submission.create({
      data: {
        userId,
        code,
        language,
        questionId,
      },
    });

    try {
      const redis = await getRedisClient();
      const job: SubmissionJob = {
        type: "submission",
        submissionId: submission.id,
        userId,
        questionId,
        code,
        language,
        attempt: 0,
      };
      await redis.lPush(JOB_QUEUE, JSON.stringify(job));
    } catch (queueErr) {
      console.error("Failed to push submission to Redis queue:", queueErr);

      await prisma.submission.update({
        where: { id: submission.id },
        data: {
          status: "InternalError",
          output: "System error: Failed to enqueue submission for evaluation.",
        },
      });

      return res.status(503).json({
        message: "Queue service unavailable. Submission failed.",
      });
    }

    res.status(201).json({
      message: "Code submitted successfully",
      status: submission.status,
      submissionId: submission.id,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      message: "Internal server error",
    });
  }
};

export const runCode = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const parsed = runCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: firstIssue(parsed.error) });
    }
    const { code, language, questionId, customTestCases } = parsed.data;

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { id: true },
    });

    if (!question) {
      return res.status(404).json({
        message: "Question not found",
      });
    }

    const runId = crypto.randomUUID();

    // Listen before enqueueing so a fast result cannot be missed.
    let resolveResult!: (message: string | null) => void;
    const result = new Promise<string | null>((resolve) => (resolveResult = resolve));
    let stopListening: () => void;
    try {
      stopListening = await listen(runResultChannel(runId), (message) => resolveResult(message));
    } catch (subscribeErr) {
      console.error("Failed to subscribe for run result:", subscribeErr);
      return res.status(503).json({
        message: "Queue service unavailable. Code run failed.",
      });
    }
    const timer = setTimeout(() => resolveResult(null), RUN_RESULT_TIMEOUT_MS);

    try {
      const redis = await getRedisClient();
      const job: RunJob = {
        type: "run",
        runId,
        userId,
        questionId,
        code,
        language,
        customTestCases: customTestCases ?? [],
        enqueuedAt: Date.now(),
      };
      await redis.lPush(JOB_QUEUE, JSON.stringify(job));
    } catch (queueErr) {
      console.error("Failed to enqueue run request:", queueErr);
      clearTimeout(timer);
      stopListening();
      return res.status(503).json({
        message: "Queue service unavailable. Code run failed.",
      });
    }

    const rawResult = await result;
    clearTimeout(timer);
    stopListening();

    if (!rawResult) {
      return res.status(408).json({
        message: "Execution timed out. Please try again.",
      });
    }

    let parsedResult;
    try {
      parsedResult = JSON.parse(rawResult);
    } catch {
      return res.status(500).json({ message: "Malformed runner result" });
    }

    return res.status(200).json(parsedResult);
  } catch (err) {
    console.error("runCode error:", err);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

