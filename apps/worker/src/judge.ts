import type { RunResult } from "./process";

export type Verdict = "Accepted" | "WrongAnswer" | "TLE" | "MLE" | "RuntimeError";
export type OutputChecker = "exact" | "tokens" | "float";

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

const FLOAT_TOLERANCE = 1e-6;
const NUMBER_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

function tokens(s: string): string[] {
  return s.split(/\s+/).filter(Boolean);
}

function floatTokenEquals(actual: string, expected: string): boolean {
  if (actual === expected) return true;
  if (!NUMBER_PATTERN.test(actual) || !NUMBER_PATTERN.test(expected)) return false;
  const a = Number(actual);
  const e = Number(expected);
  const diff = Math.abs(a - e);
  return diff <= FLOAT_TOLERANCE || diff <= FLOAT_TOLERANCE * Math.abs(e);
}

/** Compares program output with the expected output using the question's checker. */
export function outputMatches(actual: string, expected: string, checker: OutputChecker = "exact"): boolean {
  switch (checker) {
    case "exact":
      return normalize(actual) === normalize(expected);
    case "tokens": {
      const a = tokens(actual);
      const e = tokens(expected);
      return a.length === e.length && a.every((t, i) => t === e[i]);
    }
    case "float": {
      const a = tokens(actual);
      const e = tokens(expected);
      return a.length === e.length && a.every((t, i) => floatTokenEquals(t, e[i]!));
    }
  }
}

export interface EvaluateOptions {
  checker?: OutputChecker;
  /** Time limit for this language; a run measured above it is a TLE. */
  timeLimitMs?: number;
}

/**
 * Classifies one test execution. `expected === null` means there is no
 * reference output (a custom run input), so only crashes/limits can fail it.
 */
export function evaluateCase(result: RunResult, expected: string | null, options: EvaluateOptions = {}): CaseOutcome {
  const { exitCode, output, error } = result;
  const overLimit =
    options.timeLimitMs !== undefined && result.timeMs !== undefined && result.timeMs > options.timeLimitMs;
  const timedOut = result.timedOut || overLimit;
  const outOfMemory = exitCode === 137 && !timedOut;
  const runtimeError =
    !timedOut &&
    !outOfMemory &&
    (exitCode !== 0 || (error.trim().length > 0 && output.trim().length === 0));

  const failedToRun = timedOut || outOfMemory || runtimeError;
  const passed = !failedToRun && (expected === null || outputMatches(output, expected, options.checker));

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
