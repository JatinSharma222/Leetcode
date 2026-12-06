import { describe, expect, it } from "bun:test";
import type { RunResult } from "./process";
import { parseTimeStats } from "./sandbox";

const raw = (error: string, exitCode: number | null = 0): RunResult => ({
  exitCode,
  output: "",
  error,
  timedOut: false,
  durationMs: 120,
});

describe("parseTimeStats", () => {
  it("extracts time and memory and strips the stats line", () => {
    const r = parseTimeStats(raw("__JUDGE_STATS__ 0.15 8980\n"));
    expect(r.timeMs).toBe(150);
    expect(r.memoryKb).toBe(8980);
    expect(r.error).toBe("");
  });
  it("keeps the program's own stderr", () => {
    const r = parseTimeStats(raw("Traceback\nValueError\nCommand exited with non-zero status 1\n__JUDGE_STATS__ 0.02 9000\n", 1));
    expect(r.error).toBe("Traceback\nValueError");
    expect(r.exitCode).toBe(1);
  });
  it("maps a signal death to 128+signal", () => {
    const r = parseTimeStats(raw("Command terminated by signal 9\n__JUDGE_STATS__ 0.01 128612\n", 9));
    expect(r.exitCode).toBe(137);
    expect(r.error).toBe("");
  });
  it("ignores a spoofed marker printed before the real one", () => {
    const r = parseTimeStats(raw("__JUDGE_STATS__ 0.00 1\n__JUDGE_STATS__ 0.50 5000\n"));
    expect(r.timeMs).toBe(500);
    expect(r.error).toBe("__JUDGE_STATS__ 0.00 1");
  });
  it("leaves results without stats untouched", () => {
    const input = raw("docker: error", 125);
    expect(parseTimeStats(input)).toEqual(input);
  });
});
