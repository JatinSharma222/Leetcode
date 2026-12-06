import { prisma } from "@repo/db";
import { submissionEventsChannel, type SubmissionJob } from "@repo/shared";
import { evaluateCase, isFatal, overallVerdict, type CaseOutcome } from "../judge";
import { resultClient } from "../redis";
import { cleanupSession, prepareExecution, runTestInSession } from "../sandbox";
import { loadJudgeSettings, memoryLimitMessage } from "./question";

async function publishEvent(submissionId: string, event: Record<string, unknown>) {
  await resultClient.publish(submissionEventsChannel(submissionId), JSON.stringify(event));
}

/** Marks a submission as failed without running tests and notifies live viewers. */
async function failSubmission(submissionId: string, status: "InternalError" | "CompileError", output: string) {
  await prisma.submission.update({
    where: { id: submissionId },
    data: { status, output },
  });
  await publishEvent(submissionId, { type: "completed", status, output, error: output });
}

export async function handleSubmission(job: SubmissionJob) {
  const { code, language, submissionId, questionId, userId } = job;
  console.log(`[Worker] Processing submission ${submissionId} for user ${userId}`);

  try {
    const testCases = await prisma.testCase.findMany({
      where: { questionId },
      orderBy: { order: "asc" },
    });

    if (testCases.length === 0) {
      return await failSubmission(submissionId, "InternalError", "No test cases configured for this question.");
    }

    const settings = await loadJudgeSettings(questionId);
    await publishEvent(submissionId, { type: "compiling" });
    const session = await prepareExecution(language, code, settings);

    try {
      if (session.compileError) {
        await prisma.submission.update({
          where: { id: submissionId },
          data: { passedCount: 0, totalCount: testCases.length },
        });
        return await failSubmission(submissionId, "CompileError", session.compileError);
      }

      const outcomes: CaseOutcome[] = [];
      const resultRows: {
        testCaseId: string;
        passed: boolean;
        actualOutput: string;
        timedOut: boolean;
        timeMs: number | null;
        memoryKb: number | null;
      }[] = [];
      let lastOutput = "";
      let firstFailingOutput = "";

      for (const testCase of testCases) {
        const result = await runTestInSession(session, testCase.input);
        const outcome = evaluateCase(result, testCase.expectedOutput, {
          checker: settings.checker,
          timeLimitMs: session.timeLimitMs,
        });
        outcomes.push(outcome);

        const errorNote = outcome.outOfMemory ? memoryLimitMessage(session.memoryLimitMb) : result.error.trim();
        const output = result.output.trim();
        const displayOutput = errorNote ? (output ? `${output}\n[Stderr]: ${errorNote}` : errorNote) : output;

        if (!outcome.passed && !firstFailingOutput) firstFailingOutput = displayOutput;
        lastOutput = displayOutput;

        resultRows.push({
          testCaseId: testCase.id,
          passed: outcome.passed,
          actualOutput: displayOutput,
          timedOut: outcome.timedOut,
          timeMs: result.timeMs ?? null,
          memoryKb: result.memoryKb ?? null,
        });

        await publishEvent(submissionId, {
          type: "testcase",
          current: resultRows.length,
          total: testCases.length,
          passed: outcome.passed,
          durationMs: result.timeMs ?? 0,
          memoryKb: result.memoryKb ?? null,
        });

        // Stop early on resource-limit or runtime failures
        if (isFatal(outcome)) break;
      }

      const status = overallVerdict(outcomes);
      const passedCount = outcomes.filter((o) => o.passed).length;
      const allPassed = passedCount === testCases.length;
      const finalOutput = allPassed ? lastOutput : firstFailingOutput || lastOutput;
      const times = resultRows.map((r) => r.timeMs).filter((t): t is number => t !== null);
      const memories = resultRows.map((r) => r.memoryKb).filter((m): m is number => m !== null);
      const timeMs = times.length > 0 ? Math.max(...times) : null;
      const memoryKb = memories.length > 0 ? Math.max(...memories) : null;

      console.log(`[Worker] ${passedCount}/${testCases.length} passed, status: ${status}`);

      await prisma.$transaction([
        prisma.submission.update({
          where: { id: submissionId },
          data: { status, output: finalOutput, passedCount, totalCount: testCases.length, timeMs, memoryKb },
        }),
        prisma.submissionResult.createMany({
          data: resultRows.map((r) => ({ submissionId, ...r })),
        }),
      ]);

      await publishEvent(submissionId, {
        type: "completed",
        status,
        passedCount,
        totalCount: testCases.length,
        output: finalOutput,
        timeMs,
        memoryKb,
        cases: resultRows.map((r) => ({ passed: r.passed, timedOut: r.timedOut, timeMs: r.timeMs, memoryKb: r.memoryKb })),
      });
    } finally {
      await cleanupSession(session);
    }
  } catch (err: any) {
    console.error(`[Worker] Error processing submission ${submissionId}:`, err);
    try {
      await failSubmission(submissionId, "InternalError", `Worker runtime error: ${err?.message || "Internal error"}`);
    } catch (dbErr) {
      console.error("Failed to update submission status after error:", dbErr);
    }
  }
}
