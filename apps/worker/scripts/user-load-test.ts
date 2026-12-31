/**
 * User load test: simulates people using the site and finds how many can be
 * active at once. Each user loops over: list problems -> open one -> Run ->
 * Submit -> watch the verdict -> view submissions, pausing between actions.
 *
 *   bun run user-load-test [--users 25,50,100,200] [--duration 120] [--think 15]
 *                          [--read-only] [--api http://localhost:3001] [--allow-remote]
 *
 *   --users      user counts to try in turn; stops at the first one that fails
 *   --duration   measured seconds per stage, after users have ramped up
 *   --think      average pause between a user's actions, in seconds
 *   --read-only  browse only, to measure the API without the judge
 *
 * Needs the same setup as `load-test`: backend and worker running, demo users
 * seeded, and a very high SUBMISSION_RATE_LIMIT_MAX, because all simulated
 * users share the 8 demo accounts. Remote targets need --allow-remote.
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

/** A stage passes when it stays within all of these and has no other errors. */
const MAX_READ_P95_MS = 500;
const MAX_VERDICT_P95_MS = 10_000;
const MAX_RUN_TIMEOUT_RATE = 0.01;

/** After a stage ends, how long to wait for actions already in progress. */
const DRAIN_MS = 60_000;
const PROGRESS_MS = 15_000;

const { values: args } = parseArgs({
  options: {
    users: { type: "string", default: "25,50,100,200" },
    duration: { type: "string", default: "120" },
    think: { type: "string", default: "15" },
    "read-only": { type: "boolean", default: false },
    api: { type: "string", default: "http://localhost:3001" },
    "allow-remote": { type: "boolean", default: false },
  },
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function positive(name: string, value: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) fail(`--${name} must be a positive number, got "${value}"`);
  return n;
}

const STAGES = args.users.split(",").map((n) => Math.ceil(positive("users", n)));
const DURATION_MS = positive("duration", args.duration) * 1000;
const THINK_MS = positive("think", args.think) * 1000;
const READ_ONLY = args["read-only"];

if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(args.api).hostname) && !args["allow-remote"]) {
  fail(`${args.api} is not on this machine. This test can overload a server; pass --allow-remote if you mean it.`);
}

const client = createLoadClient(args.api);
const jobs = loadReferenceJobs();

type Kind = "read" | "run" | "verdict";

/** Measurements for one stage. Actions started during ramp-up are not recorded. */
class Stage {
  readonly latencies: Record<Kind, number[]> = { read: [], run: [], verdict: [] };
  readonly errors = new Map<string, number>();
  runTimeouts = 0;
  /** Runs and submissions judged inside the measured window. */
  judged = 0;
  readonly measureFrom: number;
  readonly measureUntil: number;
  /** Aborts whatever is still in progress once the drain time is over. */
  readonly abort = new AbortController();

  constructor(readonly users: number, readonly rampMs: number) {
    this.measureFrom = performance.now() + rampMs;
    this.measureUntil = this.measureFrom + DURATION_MS;
  }

  get over() {
    return performance.now() >= this.measureUntil;
  }

  measures(startedAt: number) {
    return startedAt >= this.measureFrom && startedAt < this.measureUntil;
  }

  record(kind: Kind, startedAt: number) {
    if (this.measures(startedAt)) this.latencies[kind].push(performance.now() - startedAt);
  }

  countJudged() {
    if (this.measures(performance.now())) this.judged++;
  }

  error(label: string, startedAt: number) {
    if (this.measures(startedAt)) this.errors.set(label, (this.errors.get(label) ?? 0) + 1);
  }

  p(kind: Kind, percent: number) {
    return percentile(this.latencies[kind].toSorted((a, b) => a - b), percent);
  }

  get runTimeoutRate() {
    return this.latencies.run.length === 0 ? 0 : this.runTimeouts / this.latencies.run.length;
  }

  get errorCount() {
    return [...this.errors.values()].reduce((sum, n) => sum + n, 0);
  }

  /** Reasons this stage failed; empty if it passed. */
  problems(): string[] {
    const reasons: string[] = [];
    const measured = Object.values(this.latencies).reduce((sum, list) => sum + list.length, 0);
    if (measured === 0) reasons.push("nothing was measured; use a longer --duration or shorter --think");
    if (this.p("read", 95) > MAX_READ_P95_MS) reasons.push(`page reads p95 over ${MAX_READ_P95_MS} ms`);
    if (this.p("verdict", 95) > MAX_VERDICT_P95_MS) reasons.push(`verdict p95 over ${MAX_VERDICT_P95_MS / 1000} s`);
    if (this.runTimeoutRate > MAX_RUN_TIMEOUT_RATE) {
      reasons.push(`${(this.runTimeoutRate * 100).toFixed(1)}% of Runs timed out`);
    }
    if (this.errorCount > 0) reasons.push(`${this.errorCount} errors`);
    return reasons;
  }
}

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Pauses for 50-150% of the average think time. Returns false when the stage is over. */
async function think(stage: Stage): Promise<boolean> {
  const pause = THINK_MS * (0.5 + Math.random());
  await Bun.sleep(Math.max(0, Math.min(pause, stage.measureUntil - performance.now())));
  return !stage.over;
}

async function read(stage: Stage, token: string, name: string, route: string) {
  const startedAt = performance.now();
  try {
    const res = await client.get(token, route, stage.abort.signal);
    await res.arrayBuffer();
    if (!res.ok) stage.error(`${name}: HTTP ${res.status}`, startedAt);
  } catch (err) {
    stage.error(`${name}: ${messageOf(err)}`, startedAt);
  }
  stage.record("read", startedAt);
}

async function run(stage: Stage, token: string, job: Job) {
  const startedAt = performance.now();
  try {
    const res = await client.postJob(token, "/submission/run", job, stage.abort.signal);
    if (res.status === 408) {
      await res.arrayBuffer();
      if (stage.measures(startedAt)) stage.runTimeouts++;
    } else if (!res.ok) {
      await res.arrayBuffer();
      stage.error(`Run: HTTP ${res.status}`, startedAt);
    } else {
      const { status } = (await res.json()) as { status: string };
      stage.countJudged();
      if (status !== "Accepted") stage.error(`Run of a correct solution: ${status}`, startedAt);
    }
  } catch (err) {
    if (err instanceof RateLimitedError) throw err;
    stage.error(`Run: ${messageOf(err)}`, startedAt);
  }
  stage.record("run", startedAt);
}

async function submit(stage: Stage, token: string, job: Job) {
  const startedAt = performance.now();
  try {
    const id = await client.submit(token, job, stage.abort.signal);
    const status = await client.followVerdict(token, id, stage.abort.signal);
    if (status !== "Timeout") stage.countJudged();
    if (status !== "Accepted") stage.error(`Submission of a correct solution: ${status}`, startedAt);
  } catch (err) {
    if (err instanceof RateLimitedError) throw err;
    stage.error(messageOf(err), startedAt);
  }
  stage.record("verdict", startedAt);
}

async function simulateUser(stage: Stage, token: string, startDelayMs: number) {
  await Bun.sleep(startDelayMs);
  while (!stage.over) {
    const job = pick(jobs);
    await read(stage, token, "Problem list", "/questions?limit=100");
    if (!(await think(stage))) return;
    await read(stage, token, "Problem page", `/questions/${job.questionId}`);
    if (!(await think(stage))) return;
    if (!READ_ONLY) {
      await run(stage, token, job);
      if (!(await think(stage))) return;
      await submit(stage, token, job);
      if (stage.over) return;
    }
    await read(stage, token, "Submissions", "/submission/submissions?limit=20");
    if (!(await think(stage))) return;
  }
}

async function runStage(users: number, tokens: string[]): Promise<Stage> {
  // Spread arrivals over one full loop so users are not all on the same step.
  const rampMs = THINK_MS * (READ_ONLY ? 3 : 5);
  const stage = new Stage(users, rampMs);
  console.log(`\n${users} users: ${seconds(rampMs)} ramp-up, then ${seconds(DURATION_MS)} measured...`);

  const progress = setInterval(() => {
    const now = performance.now();
    const phase =
      now < stage.measureFrom ? "ramping up" : now < stage.measureUntil ? "measuring" : "waiting for unfinished actions";
    const { read, run, verdict } = stage.latencies;
    console.log(
      `  ${phase}: ${read.length} reads, ${run.length} runs, ${verdict.length} submissions, ` +
        `${stage.runTimeouts} Run timeouts, ${stage.errorCount} errors`,
    );
  }, PROGRESS_MS);
  const drain = setTimeout(() => stage.abort.abort(), rampMs + DURATION_MS + DRAIN_MS);

  try {
    await Promise.all(
      Array.from({ length: users }, (_, i) => simulateUser(stage, tokens[i % tokens.length]!, (i / users) * rampMs)),
    );
  } finally {
    clearInterval(progress);
    clearTimeout(drain);
  }
  return stage;
}

function report(stage: Stage) {
  const row = (name: string, kind: Kind) => {
    const list = stage.latencies[kind];
    if (list.length === 0) return;
    const [p50, p95, p99] = [50, 95, 99].map((p) => seconds(stage.p(kind, p)));
    console.log(`  ${name.padEnd(20)} ${String(list.length).padStart(6)}   p50 ${p50}   p95 ${p95}   p99 ${p99}`);
  };
  console.log("");
  row("Page reads", "read");
  row("Run", "run");
  row("Submit to verdict", "verdict");
  if (!READ_ONLY) {
    console.log(`  Run timeouts (408): ${stage.runTimeouts} (${(stage.runTimeoutRate * 100).toFixed(1)}%)`);
    console.log(`  Judged: ${judgedPerMinute(stage)} runs + submissions per minute`);
  }
  for (const [label, count] of stage.errors) console.log(`  Error x${count}: ${label}`);
  const reasons = stage.problems();
  console.log(reasons.length === 0 ? "  PASS" : `  FAIL: ${reasons.join("; ")}`);
}

const judgedPerMinute = (stage: Stage) => ((stage.judged / DURATION_MS) * 60_000).toFixed(0);

/** Markdown, so it can be pasted into the README. */
function summary(stages: Stage[]) {
  console.log("\n| Users | Reads/s | Read p95 | Run p95 | Run timeouts | Verdict p95 | Judged/min | Errors | Result |");
  console.log("| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |");
  for (const s of stages) {
    const cells = [
      s.users,
      (s.latencies.read.length / (DURATION_MS / 1000)).toFixed(1),
      `${s.p("read", 95).toFixed(0)} ms`,
      READ_ONLY ? "-" : seconds(s.p("run", 95)),
      READ_ONLY ? "-" : `${(s.runTimeoutRate * 100).toFixed(1)}%`,
      READ_ONLY ? "-" : seconds(s.p("verdict", 95)),
      READ_ONLY ? "-" : judgedPerMinute(s),
      s.errorCount,
      s.problems().length === 0 ? "pass" : "fail",
    ];
    console.log(`| ${cells.join(" | ")} |`);
  }
}

try {
  const health = await fetch(`${client.api}/health`).catch(() => null);
  if (!health?.ok) fail(`No healthy backend at ${client.api}. Is it running, with Postgres and Redis up?`);

  const tokens = await Promise.all(DEMO_USERS.map(client.signIn));
  console.log(`Simulating users on ${client.api} (${READ_ONLY ? "browsing only" : "browse, run and submit"})`);

  const stages: Stage[] = [];
  for (const users of STAGES) {
    const stage = await runStage(users, tokens);
    stages.push(stage);
    report(stage);
    if (stage.problems().length > 0) break;
  }
  summary(stages);

  const passed = stages.filter((s) => s.problems().length === 0).at(-1);
  const failed = stages.find((s) => s.problems().length > 0);
  console.log("");
  if (passed && failed) console.log(`Handles ${passed.users} active users; ${failed.users} is too many.`);
  else if (passed) console.log(`Handles at least ${passed.users} active users. Try higher --users to find the limit.`);
  else console.log(`Failed at ${failed!.users} users. Try lower --users.`);
  if (failed && !READ_ONLY) {
    console.log("The judge may still be working through its queue; let the worker go quiet before the next test.");
  }
  process.exit(0);
} catch (err) {
  fail(messageOf(err));
}
