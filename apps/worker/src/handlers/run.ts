import { prisma } from "@repo/db";
import { runResultChannel, type RunJob } from "@repo/shared";
import { evaluateCase, normalize, overallVerdict, type CaseOutcome } from "../judge";
import { resultClient } from "../redis";
import { cleanupSession, prepareExecution, runTestInSession } from "../sandbox";
import { loadJudgeSettings, memoryLimitMessage } from "./question";

interface RunCaseResult {
  input: string;
  expectedOutput: string;
  actualOutput: string;
  error: string;
  passed: boolean;
  timedOut: boolean;
  /** In-sandbox runtime (kept as durationMs for API compatibility). */
  durationMs: number;
  memoryKb: number | null;
}

interface RunResultPayload {
  runId: string;
  status: string;
  durationMs: number;
  executionTimeMs: number;
  memoryKb: number | null;
  output: string;
  error: string;
  cases: RunCaseResult[];
}

async function sendRunResult(payload: RunResultPayload) {
  await resultClient.publish(runResultChannel(payload.runId), JSON.stringify(payload));
}

function failure(runId: string, status: string, error: string): RunResultPayload {
  return { runId, status, durationMs: 0, executionTimeMs: 0, memoryKb: null, output: "", error, cases: [] };
}

async function loadCases(job: RunJob) {
  const { questionId, customTestCases } = job;

  if (customTestCases.length > 0) {
    // Only compare against public samples so hidden test cases cannot be exfiltrated
    const sampleCases = await prisma.testCase.findMany({ where: { questionId, isSample: true } });
    return customTestCases.map((input) => {
      const match = sampleCases.find((tc) => normalize(tc.input) === normalize(input));
      return { input, expectedOutput: match ? match.expectedOutput : "" };
    });
  }

  let sampleCases = await prisma.testCase.findMany({
    where: { questionId, isSample: true },
    orderBy: { order: "asc" },
  });
  if (sampleCases.length === 0) {
    sampleCases = await prisma.testCase.findMany({
      where: { questionId },
      orderBy: { order: "asc" },
      take: 3,
    });
  }
  return sampleCases.map((tc) => ({ input: tc.input, expectedOutput: tc.expectedOutput }));
}

export async function handleRunRequest(job: RunJob) {
  const { runId, code, language, userId, questionId } = job;
  console.log(`[Worker] Running test check for user ${userId}, runId: ${runId}`);

  try {
    const casesToRun = await loadCases(job);
    if (casesToRun.length === 0) {
      return await sendRunResult(failure(runId, "InternalError", "No test cases configured for this question."));
    }

    const settings = await loadJudgeSettings(questionId);
    const session = await prepareExecution(language, code, settings);
    try {
      if (session.compileError) {
        return await sendRunResult(failure(runId, "CompileError", session.compileError));
      }

      const outcomes: CaseOutcome[] = [];
      const caseResults: RunCaseResult[] = [];

      for (const testCase of casesToRun) {
        const result = await runTestInSession(session, testCase.input);
        // Custom inputs without a matching sample have no reference output
        const outcome = evaluateCase(result, testCase.expectedOutput || null, {
          checker: settings.checker,
          timeLimitMs: session.timeLimitMs,
        });
        outcomes.push(outcome);

        caseResults.push({
          input: testCase.input,
          expectedOutput: testCase.expectedOutput,
          actualOutput: result.output.trim(),
          error: outcome.outOfMemory ? memoryLimitMessage(session.memoryLimitMb) : result.error.trim(),
          passed: outcome.passed,
          timedOut: outcome.timedOut,
          durationMs: result.timeMs ?? result.durationMs,
          memoryKb: result.memoryKb ?? null,
        });
      }

      const maxTimeMs = Math.max(0, ...caseResults.map((c) => c.durationMs));
      const memories = caseResults.map((c) => c.memoryKb).filter((m): m is number => m !== null);
      const combinedOutput = caseResults
        .map((c, i) =>
          casesToRun.length > 1 ? `Case ${i + 1}:\n${c.actualOutput || c.error}` : c.actualOutput || c.error,
        )
        .filter(Boolean)
        .join("\n\n");

      await sendRunResult({
        runId,
        status: overallVerdict(outcomes),
        durationMs: maxTimeMs,
        executionTimeMs: maxTimeMs,
        memoryKb: memories.length > 0 ? Math.max(...memories) : null,
        output: combinedOutput || (caseResults[0]?.actualOutput ?? ""),
        error: caseResults.find((c) => c.error)?.error || "",
        cases: caseResults,
      });
    } finally {
      await cleanupSession(session);
    }
  } catch (err: any) {
    console.error(`[Worker] Error running code for runId ${runId}:`, err);
    await sendRunResult(
      failure(runId, "InternalError", `Execution engine error: ${err?.message || "Internal error"}`),
    );
  }
}
