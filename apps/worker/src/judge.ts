import type { RunResult } from "./process";

export type Verdict = "Accepted" | "WrongAnswer" | "TLE" | "MLE" | "RuntimeError";

export interface CaseOutcome {
  passed: boolean;
  timedOut: boolean;
  outOfMemory: boolean;
  runtimeError: boolean;
}

/** Normalizes line endings and trailing whitespace before comparing outputs. */
export function normalize(s: string): string {
  if (!s) return "";
  return s
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

/**
 * Classifies one test execution. `expected === null` means there is no
 * reference output (a custom run input), so only crashes/limits can fail it.
 */
export function evaluateCase(result: RunResult, expected: string | null): CaseOutcome {
  const { exitCode, output, error, timedOut } = result;
  const outOfMemory = exitCode === 137 && !timedOut;
  const runtimeError =
    !timedOut &&
    !outOfMemory &&
    (exitCode !== 0 || (error.trim().length > 0 && output.trim().length === 0));

  const failedToRun = timedOut || outOfMemory || runtimeError;
  const passed = !failedToRun && (expected === null || normalize(output) === normalize(expected));

  return { passed, timedOut, outOfMemory, runtimeError };
}

/** Whether evaluation should stop after this case instead of running the rest. */
export function isFatal(outcome: CaseOutcome): boolean {
  return outcome.timedOut || outcome.outOfMemory || outcome.runtimeError;
}

/** Overall verdict; limit violations take precedence over wrong answers. */
export function overallVerdict(outcomes: CaseOutcome[]): Verdict {
  if (outcomes.some((o) => o.timedOut)) return "TLE";
  if (outcomes.some((o) => o.outOfMemory)) return "MLE";
  if (outcomes.some((o) => o.runtimeError)) return "RuntimeError";
  return outcomes.every((o) => o.passed) ? "Accepted" : "WrongAnswer";
}
