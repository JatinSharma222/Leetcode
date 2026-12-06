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
        if (output.length < MAX_OUTPUT_BUFFER_BYTES) {
          output += chunk.toString();
          if (output.length >= MAX_OUTPUT_BUFFER_BYTES) {
            output += "\n[Output truncated: exceeded 256KB buffer limit]";
          }
        }
      });
      proc.stdout.on("error", () => {});
    }

    if (proc.stderr) {
      proc.stderr.on("data", (chunk) => {
        if (error.length < MAX_OUTPUT_BUFFER_BYTES) {
          error += chunk.toString();
          if (error.length >= MAX_OUTPUT_BUFFER_BYTES) {
            error += "\n[Stderr truncated: exceeded 256KB buffer limit]";
          }
        }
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
