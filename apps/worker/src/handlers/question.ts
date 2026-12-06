import { prisma } from "@repo/db";
import { DEFAULT_LIMITS } from "../config";
import type { OutputChecker } from "../judge";
import type { ExecutionLimits } from "../sandbox";

export interface JudgeSettings extends ExecutionLimits {
  checker: OutputChecker;
}

/** Loads a question's limits and output checker. */
export async function loadJudgeSettings(questionId: string): Promise<JudgeSettings> {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
    select: { timeLimitMs: true, memoryLimitMb: true, checker: true },
  });
  return {
    timeLimitMs: question?.timeLimitMs ?? DEFAULT_LIMITS.timeLimitMs,
    memoryLimitMb: question?.memoryLimitMb ?? DEFAULT_LIMITS.memoryLimitMb,
    checker: question?.checker ?? "exact",
  };
}

export function memoryLimitMessage(memoryLimitMb: number) {
  return `Memory Limit Exceeded (${memoryLimitMb}MB)`;
}
