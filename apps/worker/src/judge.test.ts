import { describe, expect, it } from "bun:test";
import { evaluateCase, isFatal, normalize, outputMatches, overallVerdict } from "./judge";
import type { RunResult } from "./process";

const run = (overrides: Partial<RunResult> = {}): RunResult => ({
  exitCode: 0,
  output: "",
  error: "",
  timedOut: false,
  durationMs: 10,
  ...overrides,
});

describe("normalize", () => {
  it("unifies line endings and trims trailing whitespace", () => {
    expect(normalize("1 2  \r\n3\r\n\n")).toBe("1 2\n3");
  });
  it("keeps leading whitespace inside lines", () => {
    expect(normalize("  a\n  b")).toBe("a\n  b");
  });
});

describe("evaluateCase", () => {
  it("passes on matching output", () => {
    expect(evaluateCase(run({ output: "42\n" }), "42").passed).toBe(true);
  });
  it("fails on mismatched output without being fatal", () => {
    const o = evaluateCase(run({ output: "41" }), "42");
    expect(o.passed).toBe(false);
    expect(isFatal(o)).toBe(false);
  });
  it("treats a non-zero exit as a runtime error", () => {
    const o = evaluateCase(run({ exitCode: 1, output: "42" }), "42");
    expect(o.runtimeError).toBe(true);
    expect(o.passed).toBe(false);
  });
  it("treats stderr with no stdout as a runtime error", () => {
    expect(evaluateCase(run({ error: "Traceback" }), "").runtimeError).toBe(true);
  });
  it("detects out-of-memory kills", () => {
    const o = evaluateCase(run({ exitCode: 137 }), "42");
    expect(o.outOfMemory).toBe(true);
    expect(o.runtimeError).toBe(false);
  });
  it("does not report a timeout as out-of-memory", () => {
    const o = evaluateCase(run({ exitCode: 137, timedOut: true }), "42");
    expect(o.timedOut).toBe(true);
    expect(o.outOfMemory).toBe(false);
  });
  it("passes any clean run when there is no reference output", () => {
    expect(evaluateCase(run({ output: "anything" }), null).passed).toBe(true);
  });
});

describe("overallVerdict", () => {
  const pass = evaluateCase(run({ output: "1" }), "1");
  const wrong = evaluateCase(run({ output: "2" }), "1");
  const tle = evaluateCase(run({ timedOut: true }), "1");
  const mle = evaluateCase(run({ exitCode: 137 }), "1");
  const re = evaluateCase(run({ exitCode: 1 }), "1");

  it("accepts when every case passes", () => expect(overallVerdict([pass, pass])).toBe("Accepted"));
  it("reports wrong answer", () => expect(overallVerdict([pass, wrong])).toBe("WrongAnswer"));
  it("prioritizes TLE over other failures", () => expect(overallVerdict([wrong, re, mle, tle])).toBe("TLE"));
  it("prioritizes MLE over runtime errors", () => expect(overallVerdict([re, mle])).toBe("MLE"));
  it("reports runtime errors over wrong answers", () => expect(overallVerdict([wrong, re])).toBe("RuntimeError"));
});

describe("outputMatches", () => {
  it("exact ignores trailing whitespace but not spacing inside lines", () => {
    expect(outputMatches("1 2 \n", "1 2")).toBe(true);
    expect(outputMatches("1  2", "1 2")).toBe(false);
  });
  it("tokens ignores all whitespace layout", () => {
    expect(outputMatches("1\n2   3", "1 2 3", "tokens")).toBe(true);
    expect(outputMatches("1 2", "1 2 3", "tokens")).toBe(false);
  });
  it("float accepts small absolute and relative error", () => {
    expect(outputMatches("0.3333333", "0.333333333", "float")).toBe(true);
    expect(outputMatches("1000000.5", "1000000.4999999", "float")).toBe(true);
    expect(outputMatches("0.34", "0.333", "float")).toBe(false);
  });
  it("float still compares non-numeric tokens exactly", () => {
    expect(outputMatches("YES 1.0", "YES 1", "float")).toBe(true);
    expect(outputMatches("NO 1.0", "YES 1", "float")).toBe(false);
  });
});

describe("evaluateCase time limit", () => {
  it("treats a measured runtime above the limit as a timeout", () => {
    const o = evaluateCase(run({ output: "1", timeMs: 2100 }), "1", { timeLimitMs: 2000 });
    expect(o.timedOut).toBe(true);
    expect(o.passed).toBe(false);
  });
  it("accepts a runtime at the limit", () => {
    expect(evaluateCase(run({ output: "1", timeMs: 2000 }), "1", { timeLimitMs: 2000 }).passed).toBe(true);
  });
});
