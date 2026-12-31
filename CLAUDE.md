# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Online judge (LeetCode-style) as a Bun + Turborepo monorepo: `apps/frontend` (React 19 + Monaco, branded "AtelierCode"), `apps/backend` (Express 5 REST API), `apps/worker` (judge that runs user code in Docker sandboxes), `packages/db` (Prisma 7 schema/client plus problem content, imported as `@repo/db`), `packages/shared` (`@repo/shared`: languages, zod request schemas, queue job contract). Postgres 16 and Redis 7 run via `docker-compose.yml`. A single root `.env` is shared by all apps (`packages/db/src/index.ts` loads it by path).

## Commands

```bash
bun install
docker compose up -d                                  # Postgres + Redis
(cd apps/worker/docker && bash build-images.sh)       # sandbox images: leetcode-sandbox-{cpp,python,javascript}
bun run db:migrate                                    # prisma migrate dev
bun run db:seed                                       # sync packages/db/problems/* into the DB
bun run db:seed:demo                                  # dev only: demo users (password123) + submissions of every verdict
bun run db:generate                                   # regenerate Prisma client into packages/db/generated/prisma
bun run problems:verify [id ...]                      # run reference solutions + starter stubs in the sandbox
bun run sandbox:attacks [name ...]                    # hostile programs (escapes, fork/memory bombs) must be contained
bun run load-test [--count N]                         # burst of submissions via the API; needs backend+worker, db:seed:demo, high SUBMISSION_RATE_LIMIT_MAX
bun run user-load-test [--users 25,50,100]            # simulated users (browse, run, submit) in stages until one fails; same setup as load-test, --read-only skips the judge

bun run dev                                           # all apps (turbo, runs db:generate first)
bun run dev:backend | dev:worker | dev:frontend       # one app
bun run build
```

- Frontend: `bun run dev` is Bun's dev server with HMR on :3000; production serves the built `dist/` via `bun run start:frontend` (`src/server.ts`). Backend is on :3001.
- Tests use `bun:test`:
  - `cd apps/worker && bun test` — unit tests for verdicts, checkers, and the `time` stats parser (no Docker needed)
  - `cd apps/backend && NODE_ENV=test bun test` — needs live Postgres/Redis and seeded data (`bun.test.ts` uses question `two-sum`); `NODE_ENV=test` stops `index.ts` from calling `listen`
  - single file: `bun test <path>`; single test: add `-t "<name>"`
- No lint config is set up despite the root `lint` script.

## Architecture

**Queue (`packages/shared/src/jobs.ts` is the contract):** runs and submissions share one FIFO Redis list `judge:jobs` as zod-validated `{ type: "run" | "submission", ... }` jobs. The worker claims with `BLMOVE` into `judge:jobs:processing`, holds a renewable lease key while running, then `LREM`s it. A sweeper (`apps/worker/src/queue.ts`) requeues jobs whose lease lapsed (worker died) up to `MAX_SUBMISSION_ATTEMPTS`, then marks them `InternalError`; submissions stuck in `Processing` for 30 min are failed too.
- **Run** (`POST /submission/run`): backend listens on pub/sub `run_results:<runId>` *before* enqueueing and holds the HTTP request until the result or `RUN_RESULT_TIMEOUT_MS`. Nothing is persisted; stale run jobs are skipped by the worker.
- **Submit** (`POST /submission/submit`): backend creates a `Processing` row and enqueues. The worker writes `SubmissionResult` rows and the verdict, publishing progress on `submission_events:<id>`; every terminal path publishes a `completed` event. The backend relays it as SSE (`streamSubmissionProgress`), subscribing before reading DB state so a finish in between is not missed.
- Backend pub/sub goes through one shared subscriber (`apps/backend/src/lib/pubsub.ts`). Never `unsubscribe()`/`disconnect()` a node-redis client inside its own message callback: on Bun this spins the event loop forever and freezes the API.

**Worker (`apps/worker/src`):** `sandbox.ts` compiles C++ once (compiler runs as the worker uid with a tmpfs `/tmp`), then starts one locked-down container per job (`--network=none`, memory = question limit with no swap, `--cpus 0.5`, `--pids-limit 64`, `--read-only`, `--cap-drop=ALL`, `no-new-privileges`) and `docker exec`s each test under BusyBox `time`, whose stats line on stderr gives in-sandbox runtime and peak memory (`parseTimeStats`). Timed-out/OOM containers are removed because killing `docker exec` does not kill the process inside. `judge.ts` holds the pure verdict logic: TLE > MLE > RuntimeError > WrongAnswer; evaluation stops at the first TLE/MLE/runtime error.

**Problems:** each lives in `packages/db/problems/<id>/` (`problem.json` with limits/checker/hints/editorial, `statement.md`, `tests.json`, `starter/`, `solution/`), loaded by `@repo/db/problems`. Programs are stdin/stdout; starter stubs contain the I/O code and a `TODO` function. Reference solutions are never stored in the DB or served, except as the code of accepted submissions created by the dev-only `db:seed:demo`. Time limits are scaled per language (`TIME_MULTIPLIER` in `apps/worker/src/config.ts`); checkers are `exact`, `tokens`, `float`. The seed only replaces a problem's test cases when they changed, since deleting them cascades to past `SubmissionResult`s. After adding or editing a problem, run `problems:verify`. Supported languages are `cpp`, `python`, `javascript`; adding one touches `@repo/shared` languages, a Dockerfile + `build-images.sh`, and the worker's image/extension maps and exec commands.

**Statuses:** `Processing`, `Accepted`, `WrongAnswer`, `TLE`, `MLE`, `CompileError`, `RuntimeError`, and `InternalError` (judge/system faults, not the user's code).

**Backend:** routes are mounted at `/auth`, `/submission`, `/questions`, `/users` (`src/routes/index.ts`), plus `/health`. `GET /users` is the leaderboard (one ranking query in `user-controller.ts`) and `GET /users/:username` a profile; the frontend shows them at `/leaderboard` and `/u/:username`, which must not overlap API paths because of the Caddy matcher. Auth is a JWT in an HttpOnly `token` cookie, with a `Authorization: Bearer` fallback (`src/middleware/auth.ts`). The submission rate limiter (`src/middleware/rate-limiter.ts`) is backed by Redis and falls back to an in-memory store; it keys on the user ID when signed in and on `req.ip` otherwise, so `TRUST_PROXY` matters behind Caddy. CORS allows any localhost origin plus `CORS_ORIGIN`.

**Frontend:** a single-page app using `react-router`. `src/lib/api.ts` picks the API base URL in this order: `BUN_PUBLIC_API_URL`, then `http://localhost:3001` when on localhost, then same-origin relative paths (production sits behind Caddy; see `DEPLOYMENT.md`). Bookmarks and drafts are stored in localStorage under per-user keys (`src/lib/storage.ts`).

**Design system ("California Dream", light only):** tokens live in `apps/frontend/styles/globals.css`. Navy (`bg-navy`) is reserved for the single primary action per surface; ocean (`text-ocean-ink`, `ring-ocean`) for links/focus; aqua/peach/sand only in the ambient `body::before` gradient and soft tints. Text uses `text-ink` / `text-ink-secondary` / `text-ink-muted`, and states use `text-success` / `text-warning` / `text-danger` — these shades were picked to keep 4.5:1 contrast over every backdrop tint, so don't lighten them. Surfaces are the `glass`, `glass-strong`, `glass-subtle` utilities; segmented controls are `rounded-full bg-fill p-1` with a white active pill. Legacy token names (`surface-*`, `text-text-*`, `status-*`) are remapped to the new system for compatibility; prefer the new names. The `design/` folder holds the previous dark-theme mockups and is no longer the reference.

## Deployment

Production is one ARM EC2 host running `docker-compose.prod.yml`: Caddy (`deploy/Caddyfile`) serves the built frontend and HTTPS and proxies API paths to the backend, so a new top-level API route must be added there. The manual `Deploy` workflow builds the images on GitHub, then runs `deploy/deploy.sh` over SSH (migrate, seed, restart). The worker uses the host Docker socket, so its `TMPDIR` must be mounted at the same path on the host and in the container. Steps are in `DEPLOYMENT.md` (gitignored).
