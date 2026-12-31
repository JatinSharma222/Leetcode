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
import { parseArgs } from "util";
import {
  createLoadClient,
  DEMO_USERS,
  loadReferenceJobs,
  percentile,
  RateLimitedError,
  seconds,
  type Job,
} from "./lib/load-client";

const { values: args } = parseArgs({
  options: {
    count: { type: "string", default: "60" },
    api: { type: "string", default: "http://localhost:3001" },
    timeout: { type: "string", default: "300" },
  },
});

const client = createLoadClient(args.api);
const COUNT = Math.max(1, Number(args.count) || 60);
const TIMEOUT_MS = (Number(args.timeout) || 300) * 1000;
// Opening every submit connection in the same instant overflows the OS accept
// backlog (128 on macOS) and resets some of them, so cap the in-flight POSTs.
// The whole burst still reaches the queue within about a second.
const MAX_SUBMITS_IN_FLIGHT = 16;

type Outcome = { job: Job; status: string; latencyMs: number };

const jobs = loadReferenceJobs();

let submitsInFlight = 0;
const submitWaiters: (() => void)[] = [];

/** Returns the submission id and when its POST was sent (latency starts there, like a user's click). */
async function submit(token: string, job: Job): Promise<{ id: string; sentAt: number }> {
  while (submitsInFlight >= MAX_SUBMITS_IN_FLIGHT) await new Promise<void>((r) => submitWaiters.push(r));
  submitsInFlight++;
  try {
    const sentAt = performance.now();
    return { id: await client.submit(token, job), sentAt };
  } finally {
    submitsInFlight--;
    submitWaiters.shift()?.();
  }
}

async function runOne(token: string, job: Job): Promise<Outcome> {
  let id: string;
  let started: number;
  try {
    ({ id, sentAt: started } = await submit(token, job));
  } catch (err) {
    if (err instanceof RateLimitedError) throw err;
    return { job, status: `SubmitFailed (${err instanceof Error ? err.message : err})`, latencyMs: 0 };
  }
  const status = await client.followVerdict(token, id, AbortSignal.timeout(TIMEOUT_MS));
  return { job, status, latencyMs: performance.now() - started };
}

const tokens = await Promise.all(DEMO_USERS.map(client.signIn));
console.log(`Submitting ${COUNT} reference solutions (${jobs.length} distinct) as ${tokens.length} users to ${client.api}...`);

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
