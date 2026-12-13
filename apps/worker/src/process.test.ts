import { describe, expect, it } from "bun:test";
import { MAX_OUTPUT_BUFFER_BYTES } from "./config";
import { appendCapped, runProcess } from "./process";

const NOTICE = "\n[truncated]";

describe("appendCapped", () => {
  it("appends normally under the limit", () => {
    expect(appendCapped("ab", "cd", NOTICE, 10)).toBe("abcd");
  });

  it("cuts an oversized chunk to the limit and adds the notice once", () => {
    // A single chunk far larger than the limit: the case Linux pipes produced in CI.
    const result = appendCapped("abc", "x".repeat(1000), NOTICE, 10);
    expect(result).toBe("abcxxxxxxx" + NOTICE);
  });

  it("ignores everything after the limit is reached", () => {
    const full = appendCapped("", "x".repeat(20), NOTICE, 10);
    expect(appendCapped(full, "more", NOTICE, 10)).toBe(full);
  });

  it("truncates exactly at the limit", () => {
    expect(appendCapped("12345", "67890", NOTICE, 10)).toBe("1234567890" + NOTICE);
  });
});

describe("runProcess output cap", () => {
  const writeBytes = (stream: "stdout" | "stderr", bytes: number) =>
    runProcess(process.execPath, ["-e", `process.${stream}.write("a".repeat(${bytes}))`], "", 10_000);

  it("keeps small output intact", async () => {
    expect((await writeBytes("stdout", 1000)).output).toBe("a".repeat(1000));
  });

  it("never keeps more than the cap from stdout or stderr", async () => {
    const [out, err] = await Promise.all([
      writeBytes("stdout", 3 * MAX_OUTPUT_BUFFER_BYTES + 12345),
      writeBytes("stderr", 3 * MAX_OUTPUT_BUFFER_BYTES + 12345),
    ]);
    expect(out.output.split("\n[Output truncated")[0]!.length).toBe(MAX_OUTPUT_BUFFER_BYTES);
    expect(err.error.split("\n[Stderr truncated")[0]!.length).toBe(MAX_OUTPUT_BUFFER_BYTES);
  });
});
