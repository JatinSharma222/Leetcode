import fs from "fs";
import os from "os";
import path from "path";
import {
  DOCKER_CPUS,
  DOCKER_IMAGE_BY_LANGUAGE,
  DOCKER_MEMORY,
  DOCKER_PIDS_LIMIT,
  EXTENSION_BY_LANGUAGE,
  SUPPORTED_LANGUAGES,
  type Language,
} from "./config";
import { runProcess, type RunResult } from "./process";

export interface ExecutionSession {
  language: Language;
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
    "--name", containerName,
    ...hardeningArgs(DOCKER_MEMORY, DOCKER_CPUS),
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
export async function prepareExecution(language: Language, code: string): Promise<ExecutionSession> {
  const extension = EXTENSION_BY_LANGUAGE[language];
  const image = DOCKER_IMAGE_BY_LANGUAGE[language];

  // Private to the worker user; containers only see individual files mounted
  // read-only, and the compiler runs as the worker's uid.
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sandbox-"));
  fs.chmodSync(tmpDir, 0o700);

  const sourceFile = `solution.${extension}`;
  fs.writeFileSync(path.join(tmpDir, sourceFile), code, { mode: 0o644 });

  const session: ExecutionSession = { language, tmpDir, sourceFile };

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

/**
 * Phase 2: run the prepared program against one stdin input.
 */
export async function runTestInSession(
  session: ExecutionSession,
  input: string,
  timeoutMs: number,
): Promise<RunResult> {
  if (session.compileError) {
    return { exitCode: 1, output: "", error: session.compileError, timedOut: false, durationMs: 0 };
  }

  if (!session.containerName) {
    session.containerName = await startExecContainer(session);
  }
  const containerName = session.containerName;

  const result = await runProcess(
    "docker",
    ["exec", "-i", containerName, ...execCommandFor(session)],
    input,
    timeoutMs,
  );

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
