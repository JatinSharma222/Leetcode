import { spawn } from "child_process";
import { MAX_OUTPUT_BUFFER_BYTES } from "./config";

export interface RunResult {
  exitCode: number | null;
  output: string;
  error: string;
  timedOut: boolean;
  /** Host-side wall time, including process/exec startup overhead. */
  durationMs: number;
  /** In-sandbox elapsed time, when measured. */
  timeMs?: number;
  /** In-sandbox peak resident memory, when measured. */
  memoryKb?: number;
}

/**
 * Appends a chunk of process output without letting the buffer grow past
 * `limit`. A pipe can deliver one very large chunk, so the chunk itself is
 * cut to fit instead of only checking the length before appending.
 */
export function appendCapped(buffer: string, chunk: string, notice: string, limit = MAX_OUTPUT_BUFFER_BYTES): string {
  if (buffer.length >= limit) return buffer;
  const next = buffer + chunk;
  return next.length < limit ? next : next.slice(0, limit) + notice;
}

const STDOUT_NOTICE = "\n[Output truncated: exceeded 256KB buffer limit]";
const STDERR_NOTICE = "\n[Stderr truncated: exceeded 256KB buffer limit]";

/**
 * Spawns a process, feeds it stdin, and collects capped stdout/stderr.
 * The process is SIGKILLed once `timeoutMs` elapses.
 */
export function runProcess(
  cmd: string,
  args: string[],
  input: string,
  timeoutMs: number,
): Promise<RunResult> {
  return new Promise((resolve) => {
    let output = "";
    let error = "";
    let timedOut = false;
    let proc: ReturnType<typeof spawn>;
    const startTime = Date.now();

    try {
      proc = spawn(cmd, args);
    } catch (err: any) {
      return resolve({
        exitCode: -1,
        output: "",
        error: err?.message || String(err),
        timedOut: false,
        durationMs: 0,
      });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill("SIGKILL");
    }, timeoutMs);

    proc.on("error", (err) => {
      error += err?.message || String(err);
    });

    if (proc.stdout) {
      proc.stdout.on("data", (chunk) => {
        output = appendCapped(output, chunk.toString(), STDOUT_NOTICE);
      });
      proc.stdout.on("error", () => {});
    }

    if (proc.stderr) {
      proc.stderr.on("data", (chunk) => {
        error = appendCapped(error, chunk.toString(), STDERR_NOTICE);
      });
      proc.stderr.on("error", () => {});
    }

    if (proc.stdin) {
      // Suppress EPIPE if the child exits before stdin is fully written
      proc.stdin.on("error", () => {});
      try {
        if (input !== undefined && input !== null) {
          // Trailing newline so line-based stdin readers do not hang
          proc.stdin.write(input.endsWith("\n") ? input : input + "\n");
        }
        proc.stdin.end();
      } catch {}
    }

    proc.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, output, error, timedOut, durationMs: Date.now() - startTime });
    });
  });
}
