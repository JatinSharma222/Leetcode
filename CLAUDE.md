# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Online judge (LeetCode-style) as a Bun + Turborepo monorepo: `apps/frontend` (React 19 + Monaco, branded "AtelierCode"), `apps/backend` (Express 5 REST API), `apps/worker` (judge that runs user code in Docker sandboxes), `packages/db` (Prisma 7 schema/client, imported as `@repo/db`). Postgres 16 and Redis 7 run via `docker-compose.yml`. A single root `.env` is shared by all apps (`packages/db/src/index.ts` loads it by path).

## Commands

```bash
bun install
docker compose up -d                                  # Postgres + Redis
(cd apps/worker/docker && bash build-images.sh)       # sandbox images: leetcode-sandbox-{cpp,python,javascript}
bun run db:migrate                                    # prisma migrate dev
bun run db:seed                                       # upserts problems, replaces their test cases
bun run db:generate                                   # regenerate Prisma client into packages/db/generated/prisma

bun run dev                                           # all apps (turbo, runs db:generate first)
bun run dev:backend | dev:worker | dev:frontend       # one app
bun run build
```

- Frontend: `bun run dev` in `apps/frontend` serves the **built** `dist/` via Express on :3000, so run `bun run build` there to see UI changes. Backend is on :3001.
- Tests use `bun:test` and only exist in the backend:
  - `cd apps/backend && NODE_ENV=test bun test` — all tests
  - `cd apps/backend && NODE_ENV=test bun test src/middleware/rate-limiter.test.ts` — single file; add `-t "<name>"` for a single test
  - `bun.test.ts` is an integration test: it needs a live Postgres/Redis and seeded data (expects question `sum-two-numbers`). `NODE_ENV=test` stops `index.ts` from calling `listen` itself.
- No lint config is set up despite the root `lint` script.

## Architecture

**Request flow (backend ↔ worker via Redis lists):**
- **Run** (`POST /submission/run`): backend `LPUSH`es to `run_requests`, then blocks with `BRPOP` on `run_results:<runId>` until the worker replies (worker sets 60s expiry on that key). Nothing is persisted.
- **Submit** (`POST /submission/submit`): backend creates a `Submission` row with status `Processing` and `LPUSH`es to `problems`. The worker runs all test cases, writes `SubmissionResult` rows and the final verdict, and publishes progress on the pub/sub channel `submission_events:<submissionId>`. The backend relays that channel to the client as SSE (`streamSubmissionProgress` in `submission-controller.ts`).
- The worker `BRPOP`s both queues (`run_requests` before `problems`) with `WORKER_CONCURRENCY` (default 2) concurrent jobs, using separate Redis clients for blocking pops and for pushes/publishes. When changing a job or result payload, update both `apps/backend/src/controllers/submission-controller.ts` and `apps/worker/index.ts`, and the frontend types in `apps/frontend/src/lib/types.ts`.

**Worker sandboxing (`apps/worker/index.ts`, all in one file):**
- Per submission: write source to a host temp dir, compile once (C++ via a throwaway `docker run`), then start **one** long-lived locked-down container (`--network=none --memory 128m --cpus 0.5 --pids-limit 64 --read-only --security-opt=no-new-privileges`, source/binary bind-mounted read-only) and `docker exec -i` each test case with stdin input. Python/JS get a syntax check inside that container to produce `CompileError`.
- On timeout (5s TLE) or exit 137 the container is removed, since killing `docker exec` does not kill the process inside it. Submission evaluation stops at the first TLE, MLE, or runtime error.
- Output is compared after `normalize()` (CRLF → LF, trailing whitespace trimmed per line, then whole string trimmed).
- At startup the worker exits unless Docker is running and the sandbox images exist. It falls back to `sandbox-*` image names if `leetcode-sandbox-*` are missing.

**Problems are stdin/stdout programs.** There is no function-signature harness: user code reads raw stdin and prints the answer. `Question.starterTemplates` (JSON, keyed by `cpp`/`python`/`javascript`) holds full runnable programs, and problems are defined in `packages/db/prisma/seed.ts`. Supported languages are only `cpp`, `python`, `javascript`. Adding one means changing the Dockerfile, `build-images.sh`, the worker's language maps and exec commands, and the backend's language validation.

**Statuses:** `SubmissionStatus` includes the legacy values `Success` and `Failure`. Queries and UI treat `Success` as `Accepted` and `Failure` as `RuntimeError` (see `getSubmissions` and `apps/frontend/src/lib/ui.ts`). Keep that mapping when adding filters or stats.

**Backend:** routes are mounted at `/auth`, `/submission`, `/questions` (`src/routes/index.ts`), plus `/health`. Auth is a JWT in an HttpOnly `token` cookie, with a `Authorization: Bearer` fallback (`src/middleware/auth.ts`). The submission rate limiter (`src/middleware/rate-limiter.ts`) is backed by Redis and falls back to an in-memory store; it keys on the user ID when signed in and on `req.ip` otherwise, so `TRUST_PROXY` matters behind Nginx. CORS allows any localhost origin plus `CORS_ORIGIN`.

**Frontend:** a single-page app using `react-router`. `src/lib/api.ts` picks the API base URL in this order: `BUN_PUBLIC_API_URL`, then `http://localhost:3001` when on localhost, then same-origin relative paths (production sits behind Nginx; see `DEPLOYMENT.md`). Bookmarks and drafts are stored in localStorage under per-user keys (`src/lib/storage.ts`). Design mockups that the UI follows are in `design/`.

## Deployment

`DEPLOYMENT.md` documents a single EC2 host: Nginx + Let's Encrypt in front of the frontend (:3000) and backend (:3001), with Postgres and Redis in Docker. The worker needs direct access to the host Docker daemon, so it cannot run on serverless platforms.
