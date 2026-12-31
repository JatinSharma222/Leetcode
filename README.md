# Distributed Online Judge

[![CI](https://github.com/JatinSharma222/Leetcode/actions/workflows/ci.yml/badge.svg)](https://github.com/JatinSharma222/Leetcode/actions/workflows/ci.yml)

**Live demo: [judge.jatin-sharma.tech](https://judge.jatin-sharma.tech)**. Sign in as `demo` / `password123` (the demo accounts reset every night).

A LeetCode-style platform for solving coding problems in the browser. You write code in a full editor, run it against sample cases, and submit it to be judged against every hidden test. Verdicts stream back live while the tests run.

User code never runs on the API server. It goes through a Redis job queue to separate judge workers, which run each submission inside a locked-down Docker sandbox.

**Languages:** C++ · Python · JavaScript

**Load tested:** 100 active users with a p95 verdict time of 1.6 s, and a burst of 300 submissions with none lost (on an M4 laptop, 4 jobs at once). [Details](#performance--reliability)

![Solving a problem in the editor](docs/recording.gif)

---

## Screenshots

| Problems and progress | Submission history and detail |
| :---: | :---: |
| ![Problem list with solved stats](docs/problem-list.png) | ![Submissions list with an accepted C++ submission open](docs/submission.png) |

---

## Features

- **In-browser editor:** Monaco (the VS Code editor) with starter code, drafts saved per problem, and bookmarks.
- **Run vs. Submit:** *Run* checks your code against the sample cases and saves nothing. *Submit* judges it against every test and keeps the result.
- **Live verdicts:** test-by-test progress is streamed to the browser over Server-Sent Events.
- **Real verdicts:** `Accepted`, `Wrong Answer`, `Time Limit Exceeded`, `Memory Limit Exceeded`, `Runtime Error` and `Compile Error`, with runtime and memory measured inside the sandbox.
- **Fair limits:** time limits scale per language (Python gets more time than C++).
- **Fault tolerant:** if a worker crashes mid-job, the job is picked up again automatically.
- **Submission history and stats** per user, plus hints and editorials for each problem.
- **Leaderboard and profiles:** users are ranked by problems solved, with ties going to whoever got there first. Each profile shows rank, progress, recently solved problems and activity, but never anyone's code.

---

## Architecture

![Architecture](docs/architecture.png)

The system has four parts:

| Part | What it does |
| :--- | :--- |
| **Browser** | React app with the code editor |
| **Server** | Caddy in front of the Express API. The API handles login, problems and submissions. It never runs user code. |
| **Job Queue** (Redis) | Holds waiting jobs and carries live progress updates back to the API |
| **Judge Workers** | Take jobs from the queue, run the tests in a sandbox, and save the verdict. You can run as many as you need. |

All data (users, problems, test cases, submissions and per-test results) lives in **PostgreSQL**.

A queue lets slow, CPU-heavy judging scale separately from the API. A burst of submissions just makes the queue longer and never slows the site down. To judge faster, add more workers.

---

## What happens when you click Submit

![Submit flow](docs/submission-flow.png)

1. The API saves the submission as *pending* and adds a job to the queue.
2. A judge worker picks up the job and runs your code against each test case in the sandbox.
3. After each test, the worker publishes a progress update. The API forwards it to your browser as it happens.
4. Judging stops at the first time-limit, memory-limit or runtime failure. Otherwise every test runs and the output is compared with the expected answer.
5. The worker saves the per-test results and the final verdict, and the browser shows it.

**Run** follows the same path with the sample cases only. Nothing is saved, and the result comes back directly in the HTTP response.

**Reliability:** while a worker is judging, it holds a lease on the job. If the worker dies, the lease expires and the job goes back into the queue. A job that keeps failing is marked `InternalError` instead of being retried forever.

---

## Sandbox security

Submitted code is untrusted, so each job runs in its own throwaway container with these restrictions:

| Control | Setting |
| :--- | :--- |
| No network | `--network=none` |
| Memory cap, no swap | `--memory` = the problem's limit, `--memory-swap` equal to it |
| CPU cap | `--cpus 0.5` |
| Fork-bomb guard | `--pids-limit 64` |
| Read-only filesystem | `--read-only` |
| No privileges | `--cap-drop=ALL`, `--security-opt=no-new-privileges` |
| File handle cap | `--ulimit nofile=256:256` |

`bun run sandbox:attacks` runs hostile programs through the real sandbox on every CI run, and checks that each one is contained:

| Attack | Result |
| :--- | :--- |
| Connect out over TCP or HTTP | Blocked: no network |
| Write to `/`, `/tmp`, the home folder, its own source or `/etc/passwd` | Blocked: read-only filesystem and mounts |
| Look for the host's secrets (`DATABASE_URL`, `JWT_SECRET`) or the Docker socket | Not present |
| Become root (`setuid(0)`) | Blocked: runs as an unprivileged user, no capabilities |
| Start 200 threads, or open 1,000 files | Stopped at the process and file limits |
| `#include` a device file to hang the compiler | Compile error |
| Infinite loop, sleeping forever, or flooding stdout | Time Limit Exceeded, output capped at 256 KB |
| Fork bomb | Contained by the process limit, then killed |
| Allocate memory until something breaks | Memory Limit Exceeded |
| Leave a process running after exiting | Container removed anyway |

After every attack the script checks that the container is gone. At the end it checks that the judge still accepts a normal program.

C++ is compiled once per submission in a separate container, not once per test. Runtime and peak memory are measured *inside* the container, so Docker overhead doesn't count against your code. Containers that time out or run out of memory are force-removed.

---

## Design decisions

- **A Redis list with leases, not pub/sub, for jobs.** Pub/sub drops a message if no worker is listening. Workers instead claim jobs with `BLMOVE` into a processing list and renew a lease while judging. A sweeper requeues jobs whose lease ran out, so a crashed worker never loses a submission. After a few failed attempts a job is marked `InternalError` instead of looping forever.
- **Runs and submits share one queue.** Both are cheap to enqueue and expensive to judge, so one FIFO keeps ordering fair. A *Run* holds the HTTP request open and waits for its result on a pub/sub channel. It subscribes before enqueueing, so the result can't arrive before anyone is listening.
- **Subscribe before reading state.** The live-verdict stream subscribes to progress events *before* it reads the submission from the database. A submission that finishes between the two steps is still seen.
- **One container per submission, measured from inside.** Starting a container costs far more than running a test, so each submission gets one container and every test runs in it with `docker exec`. BusyBox `time` reports runtime and peak memory from inside the sandbox, so container start-up never counts against the user's code.
- **Stop at the first hard failure.** After a time-limit, memory-limit or runtime error the remaining tests can't change the verdict, so judging stops there and frees the worker.
- **Kill the container, not the exec.** Killing a timed-out `docker exec` leaves the process running inside the container, so timed-out and out-of-memory containers are removed instead.

---

## Performance & reliability

`bun run load-test` sends a burst of submissions through the real API: reference solutions spread over every problem and language, from 8 users. It follows each submission to its verdict over the live stream. Latency is measured from the submit request to the final verdict, so it includes time spent waiting in the queue.

120 submissions per run, on an Apple M4 laptop (10 cores, Docker Desktop). Each sandbox is capped at 0.5 CPU.

| Workers × jobs each | Throughput | p50 latency | p95 latency | Accepted |
| :--- | ---: | ---: | ---: | ---: |
| 1 × 1 | 121 verdicts/min | 29.3 s | 56.3 s | 120 / 120 |
| 1 × 2 | 206 verdicts/min | 17.4 s | 32.8 s | 120 / 120 |
| 1 × 4 | 267 verdicts/min | 13.2 s | 25.2 s | 120 / 120 |
| 2 × 2 | 263 verdicts/min | 13.6 s | 25.4 s | 120 / 120 |
| 2 × 4 | 321 verdicts/min | 11.2 s | 20.8 s | 120 / 120 |

Latency here is mostly time spent queueing behind the rest of the burst. Adding workers shortens the queue. On an idle judge, a single Python submission returns its verdict in about 0.4 s.

**Larger burst.** 300 submissions at once, with one worker running 4 jobs at a time, were all judged in 69.5 s (259 verdicts/min, p50 34.9 s, p95 65.5 s). All 300 were Accepted and none were lost.

**Active users.** `bun run user-load-test` simulates people who browse, run, submit and read their results, pausing about 15 s between actions. That is roughly two judge jobs per user per minute, much busier than someone actually solving a problem. A stage passes if verdict p95 stays under 10 s, page reads p95 under 500 ms, at most 1% of Runs time out, and nothing else fails. Same laptop, one worker:

| Jobs at once | Users | Run p95 | Run timeouts | Verdict p95 | Judged/min | Result |
| ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| 1 | 25 | 0.92 s | 0% | 1.15 s | 49 | pass |
| 1 | 50 | 3.62 s | 0% | 3.82 s | 94 | pass |
| 1 | 100 | 15.00 s | 34.4% | 17.92 s | 111 | fail |
| 4 | 50 | 0.91 s | 0% | 1.21 s | 96 | pass |
| 4 | 100 | 1.09 s | 0% | 1.55 s | 198 | pass |
| 4 | 200 | 13.30 s | 0% | 13.96 s | 304 | fail |

The judge is the limit, not the API: with browsing only, 2,000 users (400 requests/s) got a p95 of 5 ms with no errors. These are laptop numbers; the small live server will handle fewer.

**Crash test.** With two workers running a 60-submission burst, one was killed with `kill -9` mid-run. Its two in-flight jobs were requeued once their leases expired, and all 60 submissions were still Accepted. None were left in `Processing`. The slowest one finished in 58 s, which is the 30 s lease plus up to 15 s for the sweep, then judging.

---

## Limitations

- **One server.** Everything runs on a single small EC2 instance. Workers scale horizontally in design, but the live demo runs one.
- **The worker can reach the Docker daemon.** It starts sandboxes through the host's Docker socket. User code is locked down, but a bug in the worker itself would have host-level access.
- **No database backups.** The demo data is reset nightly, so losing it is cheap.

---

## Tech stack

| Layer | Tech |
| :--- | :--- |
| Monorepo | Bun, Turborepo, TypeScript |
| Frontend | React 19, Monaco Editor, React Router, Tailwind CSS |
| Backend | Express 5, JWT (HttpOnly cookie), Zod, Redis-backed rate limiting |
| Queue | Redis 7 (job list, leases, pub/sub) |
| Database | PostgreSQL 16, Prisma 7 |
| Judge | Bun worker + Docker sandboxes |

---

## Project structure

```
.
├── apps/
│   ├── frontend/     # React app (editor, problems, submissions)
│   ├── backend/      # Express REST API + live result streaming
│   └── worker/       # Judge: queue consumer + Docker sandbox runner
├── packages/
│   ├── db/           # Prisma schema, migrations, seeds, and all problems
│   └── shared/       # Languages, request schemas, queue job contract
├── docs/             # Diagrams
├── docker-compose.yml   # PostgreSQL + Redis
└── deploy/              # Production setup (EC2 + Caddy)
```

---

## Getting started

### Prerequisites

- [Bun](https://bun.sh/) 1.2+
- [Docker](https://www.docker.com/) (runs the database, Redis and the code sandboxes)

### Setup

```bash
# 1. Install dependencies
bun install

# 2. Create your env file (then set a real JWT_SECRET)
cp .env.example .env

# 3. Start PostgreSQL and Redis
docker compose up -d

# 4. Build the sandbox images (C++, Python, JavaScript)
(cd apps/worker/docker && bash build-images.sh)

# 5. Create the database and load the problems
bun run db:migrate
bun run db:seed

# 6. (Optional) Add demo users with submission history
bun run db:seed:demo        # e.g. user "demo", password "password123"

# 7. Start everything
bun run dev
```

Open **http://localhost:3000**. The API runs on **http://localhost:3001**.

To run a single app: `bun run dev:frontend`, `bun run dev:backend`, or `bun run dev:worker`.

### Environment variables

| Variable | Purpose |
| :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_SECRET` | Secret for signing login tokens (32+ chars) |
| `PORT` | Backend port (default `3001`) |
| `CORS_ORIGIN` | Extra allowed origins, comma-separated (localhost is always allowed) |
| `TRUST_PROXY` | Proxy hops to trust for client IPs (default `1`, matters behind Caddy) |
| `WORKER_CONCURRENCY` | Jobs each worker runs in parallel (default `2`) |
| `SUBMISSION_RATE_LIMIT_MAX` / `_WINDOW_SECONDS` | Submission rate limit (optional) |

---

## Scripts

| Command | What it does |
| :--- | :--- |
| `bun run dev` | Start frontend, backend and worker |
| `bun run build` | Build all apps |
| `bun run db:migrate` | Apply database migrations |
| `bun run db:seed` | Sync problems from `packages/db/problems` into the database |
| `bun run db:seed:demo` | Add demo users and submissions (development only) |
| `bun run db:studio` | Open Prisma Studio |
| `bun run problems:verify` | Check every problem's reference solution and starter code in the sandbox |
| `bun run sandbox:attacks` | Run hostile programs through the sandbox and check each is contained |
| `bun run load-test` | Send a burst of submissions through the API and report throughput and latency |
| `bun run user-load-test` | Simulate more and more active users (browse, run, submit) to find how many the site can handle |

---

## Adding a problem

Each problem is a folder in `packages/db/problems/<id>/`:

```
problem.json     # title, difficulty, category, time/memory limits, checker, hints, editorial
statement.md     # problem description
tests.json       # sample + hidden test cases
starter/         # starter code per language (input/output already handled)
solution/        # reference solutions (never sent to users)
```

Programs read from stdin and write to stdout. Output is checked by exact match, token by token, or with a floating-point tolerance. After adding or editing a problem:

```bash
bun run problems:verify <id>
bun run db:seed
```

---

## Testing

```bash
bun run typecheck                           # TypeScript across every workspace
cd apps/worker && bun test                  # verdict logic and checkers (no Docker needed)
cd apps/backend && NODE_ENV=test bun test   # API tests (needs Postgres + Redis + seeded data)
bun run problems:verify                     # every problem in the real sandbox (needs the images)
bun run sandbox:attacks                     # hostile programs must be contained (needs the images)
```

CI runs all of these on every push. Deploying is a separate, manual workflow.

---

## Deployment

The app runs on a single server with `docker-compose.prod.yml`: Caddy serves the frontend and HTTPS in front of the API, with PostgreSQL, Redis and the worker alongside it. The worker needs access to the host's Docker daemon, so it can't run on serverless platforms. A manual GitHub Actions workflow builds the images and deploys them over SSH. See [`deploy/`](deploy) and the [workflow](.github/workflows/deploy.yml).
