import { prisma } from "@repo/db";
import { TLE_MS, isSupportedLanguage } from "../config";
import { evaluateCase, isFatal, overallVerdict, type CaseOutcome } from "../judge";
import { resultClient } from "../redis";
import { cleanupSession, prepareExecution, runTestInSession } from "../sandbox";

export interface SubmissionJob {
  submissionId: string;
  userId: string;
  questionId: string;
  code: string;
  language: string;
}

async function publishEvent(submissionId: string, event: Record<string, unknown>) {
  await resultClient.publish(`submission_events:${submissionId}`, JSON.stringify(event));
}

export async function handleSubmission(job: SubmissionJob) {
  const { code, language, submissionId, questionId, userId } = job;
  console.log(`[Worker] Processing submission ${submissionId} for user ${userId}`);

  try {
    if (!isSupportedLanguage(language)) {
      await prisma.submission.update({
        where: { id: submissionId },
        data: { status: "Failure", output: `Unsupported language: ${language}` },
      });
      return;
    }

    const testCases = await prisma.testCase.findMany({
      where: { questionId },
      orderBy: { order: "asc" },
    });

    if (testCases.length === 0) {
      await prisma.submission.update({
        where: { id: submissionId },
        data: { status: "Failure", output: "No test cases configured for this question." },
      });
      return;
    }

    await publishEvent(submissionId, { type: "compiling" });
    const session = await prepareExecution(language, code);

    try {
      if (session.compileError) {
        await prisma.submission.update({
          where: { id: submissionId },
          data: {
            status: "CompileError",
            output: session.compileError,
            passedCount: 0,
            totalCount: testCases.length,
          },
        });
        await publishEvent(submissionId, {
          type: "completed",
          status: "CompileError",
          error: session.compileError,
        });
        return;
      }

      const outcomes: CaseOutcome[] = [];
      const resultRows: { testCaseId: string; passed: boolean; actualOutput: string; timedOut: boolean }[] = [];
      let lastOutput = "";
      let firstFailingOutput = "";

      for (const testCase of testCases) {
        const result = await runTestInSession(session, testCase.input, TLE_MS);
        const outcome = evaluateCase(result, testCase.expectedOutput);
        outcomes.push(outcome);

        const errorNote = outcome.outOfMemory ? "Memory Limit Exceeded (128MB)" : result.error.trim();
        const output = result.output.trim();
        const displayOutput = errorNote ? (output ? `${output}\n[Stderr]: ${errorNote}` : errorNote) : output;

        if (!outcome.passed && !firstFailingOutput) firstFailingOutput = displayOutput;
        lastOutput = displayOutput;

        resultRows.push({
          testCaseId: testCase.id,
          passed: outcome.passed,
          actualOutput: displayOutput,
          timedOut: outcome.timedOut,
        });

        await publishEvent(submissionId, {
          type: "testcase",
          current: resultRows.length,
          total: testCases.length,
          passed: outcome.passed,
          durationMs: outcome.timedOut ? TLE_MS : 0,
        });

        // Stop early on resource-limit or runtime failures
        if (isFatal(outcome)) break;
      }

      const status = overallVerdict(outcomes);
      const passedCount = outcomes.filter((o) => o.passed).length;
      const allPassed = passedCount === testCases.length;
      const finalOutput = allPassed ? lastOutput : firstFailingOutput || lastOutput;

      console.log(`[Worker] ${passedCount}/${testCases.length} passed, status: ${status}`);

      await prisma.$transaction([
        prisma.submission.update({
          where: { id: submissionId },
          data: { status, output: finalOutput, passedCount, totalCount: testCases.length },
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
        cases: resultRows.map((r) => ({ passed: r.passed, timedOut: r.timedOut })),
      });
    } finally {
      await cleanupSession(session);
    }
  } catch (err: any) {
    console.error(`[Worker] Error processing submission ${submissionId}:`, err);
    try {
      await prisma.submission.update({
        where: { id: submissionId },
        data: { status: "Failure", output: `Worker runtime error: ${err?.message || "Internal error"}` },
      });
    } catch (dbErr) {
      console.error("Failed to update submission status after error:", dbErr);
    }
  }
}
