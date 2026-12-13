/**
 * Load test: fires a burst of submissions of reference solutions through the
 * real API, follows each one to its verdict, and reports throughput and
 * end-to-end latency (submit request -> final verdict).
 *
 *   bun run load-test [--count 60] [--api http://localhost:3001] [--timeout 300]
 *
 * Needs the backend and at least one worker running, the demo users seeded
 * (`bun run db:seed:demo`), and the backend started with a submission rate
 * limit high enough for the burst, e.g. SUBMISSION_RATE_LIMIT_MAX=1000.
 * Run it locally, not against production.
 *
 * To check crash recovery, `kill -9` a worker while this runs: every
 * submission must still reach a final verdict once its lease expires.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { parseArgs } from "util";
import { loadAllProblems, PROBLEM_LANGUAGES, type ProblemLanguage } from "@repo/db/problems";

const { values: args } = parseArgs({
  options: {
    count: { type: "string", default: "60" },
    api: { type: "string", default: "http://localhost:3001" },
    timeout: { type: "string", default: "300" },
  },
});

const API = args.api.replace(/\/$/, "");
const COUNT = Math.max(1, Number(args.count) || 60);
const TIMEOUT_MS = (Number(args.timeout) || 300) * 1000;
const USERS = ["demo", "alice", "bob", "carol", "dave", "erin", "frank", "newbie"];
const PASSWORD = "password123";
const POLL_MS = 500;
// Opening every submit connection in the same instant overflows the OS accept
// backlog (128 on macOS) and resets some of them, so cap the in-flight POSTs.
// The whole burst still reaches the queue within about a second.
const MAX_SUBMITS_IN_FLIGHT = 16;

type Job = { questionId: string; language: ProblemLanguage; code: string };
type Outcome = { job: Job; status: string; latencyMs: number };

// Every (problem, language) pair that has a reference solution, cycled.
const jobs: Job[] = loadAllProblems().flatMap((problem) =>
  (Object.keys(PROBLEM_LANGUAGES) as ProblemLanguage[]).flatMap((language) => {
    const code = problem.solutions[language];
    return code ? [{ questionId: problem.id, language, code }] : [];
  }),
);
if (jobs.length === 0) throw new Error("No reference solutions found");

// Tokens last 7 days and sign-in is limited to 10/min per IP, so reuse them across runs.
const TOKEN_CACHE = path.join(os.tmpdir(), "judge-load-test-tokens.json");

function readTokenCache(): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(TOKEN_CACHE, "utf8"));
  } catch {
    return {};
  }
}

async function signIn(username: string): Promise<string> {
  const cacheKey = `${API} ${username}`;
  const cached = readTokenCache()[cacheKey];
  if (cached) {
    const me = await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${cached}` } });
    if (me.ok) return cached;
  }

  const res = await fetch(`${API}/auth/signin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`Sign-in as ${username} failed (${res.status}). Did you run db:seed:demo?`);
  const { token } = (await res.json()) as { token: string };
  fs.writeFileSync(TOKEN_CACHE, JSON.stringify({ ...readTokenCache(), [cacheKey]: token }));
  return token;
}

let submitsInFlight = 0;
const submitWaiters: (() => void)[] = [];

/** Returns the submission id and when its POST was sent (latency starts there, like a user's click). */
async function submit(token: string, job: Job): Promise<{ id: string; sentAt: number }> {
  while (submitsInFlight >= MAX_SUBMITS_IN_FLIGHT) await new Promise<void>((r) => submitWaiters.push(r));
  submitsInFlight++;
  try {
    const sentAt = performance.now();
    return { id: await postSubmission(token, job), sentAt };
  } finally {
    submitsInFlight--;
    submitWaiters.shift()?.();
  }
}

async function postSubmission(token: string, job: Job): Promise<string> {
  const res = await fetch(`${API}/submission/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(job),
  });
  if (res.status === 429) throw new Error("Rate limited: start the backend with SUBMISSION_RATE_LIMIT_MAX=1000");
  if (!res.ok) throw new Error(`Submit failed (${res.status}): ${await res.text()}`);
  const { submissionId } = (await res.json()) as { submissionId: string };
  return submissionId;
}

/** Follows the SSE stream until a `completed` event; returns null if it ends without one. */
async function streamVerdict(token: string, id: string, signal: AbortSignal): Promise<string | null> {
  const res = await fetch(`${API}/submission/${id}/stream`, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (!res.ok || !res.body) return null;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let end: number;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      for (const line of frame.split("\n")) {
        if (!line.startsWith("data: ")) continue;
        try {
          const event = JSON.parse(line.slice(6));
          if (event.type === "completed") return event.status as string;
        } catch {}
      }
    }
  }
  return null;
}

async function pollVerdict(token: string, id: string, signal: AbortSignal): Promise<string> {
  while (!signal.aborted) {
    const res = await fetch(`${API}/submission/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      signal,
    });
    if (res.ok) {
      const { submission } = (await res.json()) as { submission: { status: string } };
      if (submission.status !== "Processing") return submission.status;
    }
    await Bun.sleep(POLL_MS);
  }
  return "Timeout";
}

async function runOne(token: string, job: Job): Promise<Outcome> {
  let id: string;
  let started: number;
  try {
    ({ id, sentAt: started } = await submit(token, job));
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("Rate limited")) throw err;
    return { job, status: `SubmitFailed (${err instanceof Error ? err.message : err})`, latencyMs: 0 };
  }
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let status: string;
  try {
    // The stream closes after 5 minutes or on a dropped connection; fall back to polling.
    status = (await streamVerdict(token, id, signal)) ?? (await pollVerdict(token, id, signal));
  } catch {
    status = "Timeout";
  }
  return { job, status, latencyMs: performance.now() - started };
}

function percentile(sorted: number[], p: number) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)]!;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)}s`;

const tokens = await Promise.all(USERS.map(signIn));
console.log(`Submitting ${COUNT} reference solutions (${jobs.length} distinct) as ${tokens.length} users to ${API}...`);

const wallStart = performance.now();
const outcomes = await Promise.all(
  Array.from({ length: COUNT }, (_, i) => runOne(tokens[i % tokens.length]!, jobs[i % jobs.length]!)),
);
const wallMs = performance.now() - wallStart;

const latencies = outcomes
  .filter((o) => !o.status.startsWith("SubmitFailed"))
  .map((o) => o.latencyMs)
  .sort((a, b) => a - b);
const byStatus = Object.groupBy(outcomes, (o) => o.status);
const notAccepted = outcomes.filter((o) => o.status !== "Accepted");

console.log("");
console.log(`Submissions:   ${COUNT}`);
console.log(`Wall time:     ${seconds(wallMs)}`);
console.log(`Throughput:    ${((COUNT / wallMs) * 60_000).toFixed(1)} verdicts/min`);
console.log(`Latency p50:   ${seconds(percentile(latencies, 50))}`);
console.log(`Latency p95:   ${seconds(percentile(latencies, 95))}`);
console.log(`Latency p99:   ${seconds(percentile(latencies, 99))}`);
console.log(`Latency max:   ${seconds(latencies.at(-1) ?? 0)}`);
console.log(`Verdicts:      ${Object.entries(byStatus).map(([s, list]) => `${s} ${list!.length}`).join(", ")}`);

if (notAccepted.length > 0) {
  console.log("\nNot accepted:");
  for (const o of notAccepted) console.log(`  ${o.job.questionId} (${o.job.language}): ${o.status}`);
}
process.exit(notAccepted.length === 0 ? 0 : 1);
