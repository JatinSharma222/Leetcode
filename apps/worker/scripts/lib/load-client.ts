/** API client and helpers shared by the load tests (`load-test.ts`, `user-load-test.ts`). */
import fs from "fs";
import os from "os";
import path from "path";
import { loadAllProblems, PROBLEM_LANGUAGES, type ProblemLanguage } from "@repo/db/problems";

/** Accounts created by `bun run db:seed:demo`. */
export const DEMO_USERS = ["demo", "alice", "bob", "carol", "dave", "erin", "frank", "newbie"];
const PASSWORD = "password123";
const POLL_MS = 500;

export type Job = { questionId: string; language: ProblemLanguage; code: string };

/** Every (problem, language) pair that has a reference solution. */
export function loadReferenceJobs(): Job[] {
  const jobs = loadAllProblems().flatMap((problem) =>
    (Object.keys(PROBLEM_LANGUAGES) as ProblemLanguage[]).flatMap((language) => {
      const code = problem.solutions[language];
      return code ? [{ questionId: problem.id, language, code }] : [];
    }),
  );
  if (jobs.length === 0) throw new Error("No reference solutions found");
  return jobs;
}

export class RateLimitedError extends Error {
  constructor() {
    super("Rate limited: start the backend with a higher SUBMISSION_RATE_LIMIT_MAX, e.g. 100000");
  }
}

// Tokens last 7 days and sign-in is limited to 10/min per IP, so reuse them across runs.
const TOKEN_CACHE = path.join(os.tmpdir(), "judge-load-test-tokens.json");

function readTokenCache(): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(TOKEN_CACHE, "utf8"));
  } catch {
    return {};
  }
}

export function createLoadClient(baseUrl: string) {
  const api = baseUrl.replace(/\/$/, "");

  async function signIn(username: string): Promise<string> {
    const cacheKey = `${api} ${username}`;
    const cached = readTokenCache()[cacheKey];
    if (cached) {
      const me = await fetch(`${api}/auth/me`, { headers: { Authorization: `Bearer ${cached}` } });
      if (me.ok) return cached;
    }

    const res = await fetch(`${api}/auth/signin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: PASSWORD }),
    });
    if (!res.ok) throw new Error(`Sign-in as ${username} failed (${res.status}). Did you run db:seed:demo?`);
    const { token } = (await res.json()) as { token: string };
    fs.writeFileSync(TOKEN_CACHE, JSON.stringify({ ...readTokenCache(), [cacheKey]: token }));
    return token;
  }

  function get(token: string, route: string, signal?: AbortSignal): Promise<Response> {
    return fetch(`${api}${route}`, { headers: { Authorization: `Bearer ${token}` }, signal });
  }

  async function postJob(token: string, route: string, job: Job, signal?: AbortSignal): Promise<Response> {
    const res = await fetch(`${api}${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(job),
      signal,
    });
    if (res.status === 429) throw new RateLimitedError();
    return res;
  }

  /** Submits a solution and returns the submission id. */
  async function submit(token: string, job: Job, signal?: AbortSignal): Promise<string> {
    const res = await postJob(token, "/submission/submit", job, signal);
    if (!res.ok) throw new Error(`Submit failed (${res.status}): ${await res.text()}`);
    const { submissionId } = (await res.json()) as { submissionId: string };
    return submissionId;
  }

  /** Follows the SSE stream until a `completed` event; returns null if it ends without one. */
  async function streamVerdict(token: string, id: string, signal: AbortSignal): Promise<string | null> {
    const res = await get(token, `/submission/${id}/stream`, signal);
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
      const res = await get(token, `/submission/${id}`, signal);
      if (res.ok) {
        const { submission } = (await res.json()) as { submission: { status: string } };
        if (submission.status !== "Processing") return submission.status;
      }
      await Bun.sleep(POLL_MS);
    }
    return "Timeout";
  }

  /** Waits for a submission's final status, or "Timeout" once `signal` aborts. */
  async function followVerdict(token: string, id: string, signal: AbortSignal): Promise<string> {
    try {
      // The stream closes after 5 minutes or on a dropped connection; fall back to polling.
      return (await streamVerdict(token, id, signal)) ?? (await pollVerdict(token, id, signal));
    } catch {
      return "Timeout";
    }
  }

  return { api, signIn, get, postJob, submit, followVerdict };
}

export type LoadClient = ReturnType<typeof createLoadClient>;

/** `sorted` must be in ascending order. */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)]!;
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(2)}s`;
