import fs from "fs";
import os from "os";
import path from "path";
import {
  DOCKER_CPUS,
  DOCKER_IMAGE_BY_LANGUAGE,
  DOCKER_PIDS_LIMIT,
  EXEC_GRACE_MS,
  EXTENSION_BY_LANGUAGE,
  SUPPORTED_LANGUAGES,
  TIME_MULTIPLIER,
  type Language,
} from "./config";
import { runProcess, type RunResult } from "./process";

export interface ExecutionLimits {
  /** Base time limit before the per-language multiplier. */
  timeLimitMs: number;
  memoryLimitMb: number;
}

export interface ExecutionSession {
  language: Language;
  /** Effective per-test time limit for this language. */
  timeLimitMs: number;
  memoryLimitMb: number;
  tmpDir: string;
  sourceFile: string;
  compiledBinaryPath?: string;
  compileError?: string;
  containerName?: string;
}

/** Restrictions applied to every sandbox container, compile or run. */
function hardeningArgs(memory: string, cpus: string): string[] {
  return [
    "--network=none",
    "--memory", memory,
    "--memory-swap", memory, // no swap on top of the memory limit
    "--cpus", cpus,
    "--pids-limit", DOCKER_PIDS_LIMIT,
    "--read-only",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--ulimit", "nofile=256:256",
  ];
}

async function removeContainer(containerName: string): Promise<void> {
  try {
    await runProcess("docker", ["rm", "-f", containerName], "", 3000);
  } catch {}
}

async function startExecContainer(session: ExecutionSession): Promise<string> {
  const image = DOCKER_IMAGE_BY_LANGUAGE[session.language];

  let volumeMount: string;
  if (session.language === "cpp" && session.compiledBinaryPath) {
    volumeMount = `${session.compiledBinaryPath}:/bin/solution:ro`;
  } else if (session.language === "python" || session.language === "javascript") {
    volumeMount = `${path.join(session.tmpDir, session.sourceFile)}:/code/${session.sourceFile}:ro`;
  } else {
    throw new Error(`Unsupported language: ${session.language}`);
  }

  const containerName = `leetcode-exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const startArgs = [
    "run",
    "-d",
    // If the worker dies before cleanup, Docker still deletes the container once `sleep` ends.
    "--rm",
    "--name", containerName,
    ...hardeningArgs(`${session.memoryLimitMb}m`, DOCKER_CPUS),
    "-v", volumeMount,
    image,
    "sleep", "300",
  ];

  const startResult = await runProcess("docker", startArgs, "", 5000);
  if (startResult.exitCode !== 0 || startResult.timedOut) {
    await removeContainer(containerName);
    throw new Error(
      startResult.error.trim() || startResult.output.trim() || "Failed to start sandbox container",
    );
  }

  return containerName;
}

const COMPILE_MEMORY = "256m";
const COMPILE_CPUS = "1.0";

/** Runs the compiler as the worker's own uid so it can write into the private temp dir. */
function hostUserArgs(): string[] {
  return typeof process.getuid === "function" && typeof process.getgid === "function"
    ? ["--user", `${process.getuid()}:${process.getgid()}`]
    : [];
}

/**
 * Phase 1: prepare the execution environment.
 * C++ is compiled once, then a single sandbox container is started.
 * Interpreted languages start the container and run a syntax check inside it.
 */
export async function prepareExecution(
  language: Language,
  code: string,
  limits: ExecutionLimits,
): Promise<ExecutionSession> {
  const extension = EXTENSION_BY_LANGUAGE[language];
  const image = DOCKER_IMAGE_BY_LANGUAGE[language];

  // Private to the worker user; containers only see individual files mounted
  // read-only, and the compiler runs as the worker's uid.
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sandbox-"));
  fs.chmodSync(tmpDir, 0o700);

  const sourceFile = `solution.${extension}`;
  fs.writeFileSync(path.join(tmpDir, sourceFile), code, { mode: 0o644 });

  const session: ExecutionSession = {
    language,
    tmpDir,
    sourceFile,
    timeLimitMs: Math.round(limits.timeLimitMs * TIME_MULTIPLIER[language]),
    memoryLimitMb: limits.memoryLimitMb,
  };

  if (language === "cpp") {
    const compileArgs = [
      "run",
      "--rm",
      ...hardeningArgs(COMPILE_MEMORY, COMPILE_CPUS),
      ...hostUserArgs(),
      "--tmpfs", "/tmp:size=64m,exec", // compiler scratch space
      "-v", `${tmpDir}:/sandbox`,
      image,
      "sh", "-c", "g++ -std=c++17 -O2 -o /sandbox/solution /sandbox/solution.cpp",
    ];

    const compileResult = await runProcess("docker", compileArgs, "", 10000);
    if (compileResult.exitCode !== 0 || compileResult.timedOut) {
      session.compileError =
        compileResult.error.trim() ||
        compileResult.output.trim() ||
        (compileResult.timedOut ? "Compilation timed out (exceeded 10s)" : "Compilation failed");
    } else {
      session.compiledBinaryPath = path.join(tmpDir, "solution");
      try {
        fs.chmodSync(session.compiledBinaryPath, 0o755);
      } catch {}
      session.containerName = await startExecContainer(session);
    }
  } else {
    session.containerName = await startExecContainer(session);
    const checkCmd =
      language === "python"
        ? ["python3", "-B", "-c", "import sys; compile(open(sys.argv[1]).read(), sys.argv[1], 'exec')", `/code/${sourceFile}`]
        : ["node", "--check", `/code/${sourceFile}`];
    const checkResult = await runProcess("docker", ["exec", session.containerName, ...checkCmd], "", 5000);
    if (checkResult.exitCode !== 0) {
      session.compileError =
        checkResult.error.trim() ||
        checkResult.output.trim() ||
        (language === "python" ? "Python syntax error" : "JavaScript syntax error");
    }
  }

  return session;
}

function execCommandFor(session: ExecutionSession): string[] {
  switch (session.language) {
    case "cpp":
      return ["/bin/solution"];
    case "python":
      return ["python3", "-B", `/code/${session.sourceFile}`];
    case "javascript":
      return ["node", `/code/${session.sourceFile}`];
  }
}

const STATS_MARKER = "__JUDGE_STATS__";

/**
 * Extracts the stats line BusyBox `time` appends to stderr, removes it and
 * time's own exit notice, and maps signal deaths to 128+signal exit codes.
 * Only the last marker counts, so user output cannot spoof it.
 */
export function parseTimeStats(result: RunResult): RunResult {
  const lines = result.error.split("\n");
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();

  const statsIndex = lines.length - 1;
  const statsLine = lines[statsIndex];
  if (!statsLine?.startsWith(STATS_MARKER)) return result;

  const [, elapsed, maxRss] = statsLine.split(" ");
  let exitCode = result.exitCode;
  let removeFrom = statsIndex;

  const notice = lines[statsIndex - 1] ?? "";
  const signalMatch = notice.match(/^Command terminated by signal (\d+)$/);
  if (signalMatch) {
    exitCode = 128 + Number(signalMatch[1]);
    removeFrom = statsIndex - 1;
  } else if (/^Command exited with non-zero status \d+$/.test(notice)) {
    removeFrom = statsIndex - 1;
  }

  const timeMs = Math.round(Number(elapsed) * 1000);
  const memoryKb = Number(maxRss);
  return {
    ...result,
    exitCode,
    error: lines.slice(0, removeFrom).join("\n"),
    timeMs: Number.isFinite(timeMs) ? timeMs : undefined,
    memoryKb: Number.isFinite(memoryKb) ? memoryKb : undefined,
  };
}

/**
 * Phase 2: run the prepared program against one stdin input, measuring
 * elapsed time and peak memory inside the sandbox.
 */
export async function runTestInSession(session: ExecutionSession, input: string): Promise<RunResult> {
  if (session.compileError) {
    return { exitCode: 1, output: "", error: session.compileError, timedOut: false, durationMs: 0 };
  }

  if (!session.containerName) {
    session.containerName = await startExecContainer(session);
  }
  const containerName = session.containerName;

  const raw = await runProcess(
    "docker",
    ["exec", "-i", containerName, "time", "-f", `${STATS_MARKER} %e %M`, ...execCommandFor(session)],
    input,
    session.timeLimitMs + EXEC_GRACE_MS,
  );
  const result = raw.timedOut ? { ...raw, timeMs: session.timeLimitMs } : parseTimeStats(raw);

  // Killing `docker exec` does not kill the process inside the container; remove it instead.
  if (result.timedOut || result.exitCode === 137) {
    session.containerName = undefined;
    await removeContainer(containerName);
  }

  return result;
}

export async function cleanupSession(session: ExecutionSession) {
  if (session.containerName) {
    const containerName = session.containerName;
    session.containerName = undefined;
    await removeContainer(containerName);
  }
  try {
    fs.rmSync(session.tmpDir, { recursive: true, force: true });
  } catch {}
}

/**
 * Exits the process unless Docker is reachable and every sandbox image exists.
 * Falls back to un-prefixed `sandbox-*` image names.
 */
export async function verifyDockerEnvironment() {
  const dockerCheck = await runProcess("docker", ["info"], "", 5000);
  if (dockerCheck.exitCode !== 0) {
    console.error("Docker is not available. The worker requires Docker for sandboxed code execution.");
    console.error("Please install Docker and ensure it is running, then restart the worker.");
    process.exit(1);
  }

  for (const lang of SUPPORTED_LANGUAGES) {
    const preferredImage = DOCKER_IMAGE_BY_LANGUAGE[lang];
    const imageCheck = await runProcess("docker", ["image", "inspect", preferredImage], "", 5000);
    if (imageCheck.exitCode === 0) continue;

    const fallbackImage = preferredImage.replace("leetcode-", "");
    const fallbackCheck = await runProcess("docker", ["image", "inspect", fallbackImage], "", 5000);
    if (fallbackCheck.exitCode === 0) {
      DOCKER_IMAGE_BY_LANGUAGE[lang] = fallbackImage;
      continue;
    }
    console.error(`Sandbox image '${preferredImage}' (or '${fallbackImage}') not found for language '${lang}'.`);
    console.error("Run: cd apps/worker/docker && bash build-images.sh");
    process.exit(1);
  }
}
