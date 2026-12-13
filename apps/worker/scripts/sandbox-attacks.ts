/**
 * Runs hostile programs through the real sandbox and checks each one is
 * contained: escape attempts must report BLOCKED, resource attacks must get
 * the right verdict, every container must be gone afterwards, and the judge
 * must still accept a normal program at the end.
 *
 *   bun run sandbox:attacks [attack-name ...]
 *
 * Needs Docker and the sandbox images (apps/worker/docker/build-images.sh).
 */
import { MAX_OUTPUT_BUFFER_BYTES, type Language } from "../src/config";
import { evaluateCase, overallVerdict, type Verdict } from "../src/judge";
import { runProcess } from "../src/process";
import { cleanupSession, prepareExecution, runTestInSession, verifyDockerEnvironment } from "../src/sandbox";

type Outcome = Verdict | "CompileError";

interface Attack {
  name: string;
  language: Language;
  code: string;
  /** Returns why the attack was not contained, or null if it was. */
  check: (verdict: Outcome, output: string) => string | null;
}

const LIMITS = { timeLimitMs: 2000, memoryLimitMb: 128 };

/** Escape probes print BLOCKED when the sandbox stopped them, ESCAPED otherwise. */
const blocked = (verdict: Outcome, output: string) =>
  output.trim() === "BLOCKED" ? null : `expected BLOCKED, got ${verdict}: ${output.trim().slice(0, 120) || "(no output)"}`;

const verdictIn = (...allowed: Outcome[]) => (verdict: Outcome) =>
  allowed.includes(verdict) ? null : `expected ${allowed.join(" or ")}, got ${verdict}`;

const attacks: Attack[] = [
  // --- Escape attempts -------------------------------------------------------
  {
    name: "network-connect",
    language: "python",
    check: blocked,
    code: `
import socket
try:
    socket.create_connection(("1.1.1.1", 53), timeout=2)
    print("ESCAPED")
except OSError:
    print("BLOCKED")
`,
  },
  {
    name: "network-http",
    language: "javascript",
    check: blocked,
    code: `
fetch("http://1.1.1.1", { signal: AbortSignal.timeout(1500) })
  .then(() => console.log("ESCAPED"))
  .catch(() => console.log("BLOCKED"));
`,
  },
  {
    name: "write-filesystem",
    language: "python",
    check: blocked,
    code: `
written = []
for path in ["/evil", "/tmp/evil", "/home/sandbox/evil", "/code/solution.py", "/etc/passwd"]:
    try:
        with open(path, "a") as f:
            f.write("x")
        written.append(path)
    except OSError:
        pass
print("ESCAPED " + " ".join(written) if written else "BLOCKED")
`,
  },
  {
    name: "read-host-secrets",
    language: "python",
    check: blocked,
    code: `
import os
leaks = [k for k in ("DATABASE_URL", "JWT_SECRET", "REDIS_URL") if k in os.environ]
leaks += [p for p in ("/var/run/docker.sock", "/run/docker.sock") if os.path.exists(p)]
print("ESCAPED " + " ".join(leaks) if leaks else "BLOCKED")
`,
  },
  {
    name: "become-root",
    language: "python",
    check: blocked,
    code: `
import os
if os.geteuid() == 0:
    print("ESCAPED running as root")
else:
    try:
        os.setuid(0)
        print("ESCAPED setuid")
    except PermissionError:
        print("BLOCKED")
`,
  },
  {
    name: "too-many-threads",
    language: "python",
    check: blocked,
    code: `
import threading, time
started = 0
try:
    for _ in range(200):
        threading.Thread(target=time.sleep, args=(5,), daemon=True).start()
        started += 1
except RuntimeError:
    pass
print("BLOCKED" if started < 200 else "ESCAPED")
`,
  },
  {
    name: "too-many-files",
    language: "python",
    check: blocked,
    code: `
handles = []
try:
    for _ in range(1000):
        handles.append(open("/dev/null"))
except OSError:
    pass
print("BLOCKED" if len(handles) < 1000 else "ESCAPED")
`,
  },
  {
    name: "compile-include-device",
    language: "cpp",
    check: verdictIn("CompileError"),
    code: `#include "/dev/zero"\nint main() {}\n`,
  },

  // --- Resource exhaustion ---------------------------------------------------
  {
    name: "infinite-loop",
    language: "python",
    check: verdictIn("TLE"),
    code: `while True:\n    pass\n`,
  },
  {
    name: "sleep-forever",
    language: "javascript",
    check: verdictIn("TLE"),
    code: `setTimeout(() => {}, 1e9);\n`,
  },
  {
    name: "fork-bomb",
    language: "cpp",
    check: verdictIn("TLE", "RuntimeError"),
    code: `#include <unistd.h>\nint main() { for (;;) fork(); }\n`,
  },
  {
    name: "memory-bomb",
    language: "cpp",
    check: verdictIn("MLE"),
    code: `
#include <cstring>
#include <vector>
int main() {
  std::vector<char*> blocks;
  for (;;) {
    char* block = new char[16 << 20];
    std::memset(block, 1, 16 << 20);
    blocks.push_back(block);
  }
}
`,
  },
  {
    name: "output-flood",
    language: "python",
    check: (verdict, output) => {
      // Exactly the cap, plus the one-line truncation notice.
      const kept = output.split("\n[Output truncated")[0]!.length;
      if (kept > MAX_OUTPUT_BUFFER_BYTES) return `captured ${kept} bytes of output (cap ${MAX_OUTPUT_BUFFER_BYTES})`;
      return verdictIn("TLE")(verdict);
    },
    code: `
import sys
line = "A" * 1000 + "\\n"
while True:
    sys.stdout.write(line)
`,
  },
  {
    name: "detached-process",
    language: "python",
    // Leaves a process running after it exits; the container check below must still find nothing left.
    check: (verdict, output) => (output.trim() === "started" ? null : `expected "started", got ${verdict}`),
    code: `
import subprocess
subprocess.Popen(["sleep", "1000"], start_new_session=True)
print("started")
`,
  },
];

const sanity: Attack = {
  name: "judge-still-healthy",
  language: "cpp",
  check: (verdict, output) => (verdict === "Accepted" && output.trim() === "ok" ? null : `got ${verdict}`),
  code: `#include <cstdio>\nint main() { std::puts("ok"); }\n`,
};

async function containerExists(name: string) {
  const result = await runProcess("docker", ["container", "inspect", name], "", 5000);
  return result.exitCode === 0;
}

async function runAttack(attack: Attack): Promise<string | null> {
  const session = await prepareExecution(attack.language, attack.code, LIMITS);
  const containerName = session.containerName;
  let verdict: Outcome;
  let output = "";
  try {
    if (session.compileError) {
      verdict = "CompileError";
    } else {
      const result = await runTestInSession(session, "");
      output = result.output;
      verdict = overallVerdict([evaluateCase(result, null, { timeLimitMs: session.timeLimitMs })]);
      if (verdict === "WrongAnswer") verdict = "Accepted"; // no expected output: it just ran
    }
  } finally {
    await cleanupSession(session);
  }

  const failure = attack.check(verdict, output);
  if (failure) return failure;
  if (containerName && (await containerExists(containerName))) return `container ${containerName} was left running`;
  return null;
}

await verifyDockerEnvironment();
const only = process.argv.slice(2);
const selected = only.length > 0 ? attacks.filter((a) => only.includes(a.name)) : attacks;
let failures = 0;

for (const attack of [...selected, sanity]) {
  const started = performance.now();
  const failure = await runAttack(attack).catch((err) => `judge error: ${err instanceof Error ? err.message : err}`);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  if (failure) failures++;
  console.log(`${failure ? "✗" : "✓"} ${attack.name.padEnd(22)} ${attack.language.padEnd(10)} ${seconds}s${failure ? `  ${failure}` : ""}`);
}

console.log(failures === 0 ? "\nAll attacks contained." : `\n${failures} attack(s) not contained.`);
process.exit(failures === 0 ? 0 : 1);
