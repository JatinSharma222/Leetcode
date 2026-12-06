import { prisma } from "@repo/db";
import { TLE_MS, isSupportedLanguage } from "../config";
import { evaluateCase, normalize, overallVerdict, type CaseOutcome } from "../judge";
import { resultClient } from "../redis";
import { cleanupSession, prepareExecution, runTestInSession } from "../sandbox";

export interface RunJob {
  runId: string;
  code: string;
  language: string;
  questionId: string;
  userId: string;
  customTestCases?: string[];
}

interface RunCaseResult {
  input: string;
  expectedOutput: string;
  actualOutput: string;
  error: string;
  passed: boolean;
  timedOut: boolean;
  durationMs: number;
}

interface RunResultPayload {
  runId: string;
  status: string;
  durationMs: number;
  executionTimeMs: number;
  output: string;
  error: string;
  cases: RunCaseResult[];
}

async function sendRunResult(payload: RunResultPayload) {
  const key = `run_results:${payload.runId}`;
  await resultClient.lPush(key, JSON.stringify(payload));
  await resultClient.expire(key, 60);
}

function failure(runId: string, status: string, error: string): RunResultPayload {
  return { runId, status, durationMs: 0, executionTimeMs: 0, output: "", error, cases: [] };
}

async function loadCases(job: RunJob) {
  const { questionId, customTestCases } = job;

  if (customTestCases && customTestCases.length > 0) {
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
  const { runId, code, language, userId } = job;
  console.log(`[Worker] Running test check for user ${userId}, runId: ${runId}`);

  try {
    if (!isSupportedLanguage(language)) {
      return await sendRunResult(failure(runId, "Failure", `Unsupported language: ${language}`));
    }

    const casesToRun = await loadCases(job);
    if (casesToRun.length === 0) {
      return await sendRunResult(failure(runId, "Failure", "No test cases configured for this question."));
    }

    const session = await prepareExecution(language, code);
    try {
      if (session.compileError) {
        return await sendRunResult(failure(runId, "CompileError", session.compileError));
      }

      let maxDurationMs = 0;
      const outcomes: CaseOutcome[] = [];
      const caseResults: RunCaseResult[] = [];

      for (const testCase of casesToRun) {
        const result = await runTestInSession(session, testCase.input, TLE_MS);
        maxDurationMs = Math.max(maxDurationMs, result.durationMs);

        // Custom inputs without a matching sample have no reference output
        const outcome = evaluateCase(result, testCase.expectedOutput || null);
        outcomes.push(outcome);

        caseResults.push({
          input: testCase.input,
          expectedOutput: testCase.expectedOutput,
          actualOutput: result.output.trim(),
          error: outcome.outOfMemory ? "Memory Limit Exceeded (128MB)" : result.error.trim(),
          passed: outcome.passed,
          timedOut: outcome.timedOut,
          durationMs: result.durationMs,
        });
      }

      const combinedOutput = caseResults
        .map((c, i) =>
          casesToRun.length > 1 ? `Case ${i + 1}:\n${c.actualOutput || c.error}` : c.actualOutput || c.error,
        )
        .filter(Boolean)
        .join("\n\n");

      await sendRunResult({
        runId,
        status: overallVerdict(outcomes),
        durationMs: maxDurationMs,
        executionTimeMs: maxDurationMs,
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
      failure(runId, "Failure", `Execution engine error: ${err?.message || "Internal error"}`),
    );
  }
}
