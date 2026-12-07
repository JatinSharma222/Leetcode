# Distributed Online Judge

A LeetCode-style platform for solving coding problems in the browser. You write code in a full editor, run it against sample cases, and submit it to be judged against every hidden test. Verdicts stream back live while the tests run.

User code never runs on the API server. It goes through a Redis job queue to separate judge workers, which run each submission inside a locked-down Docker sandbox.

**Languages:** C++ · Python · JavaScript

---

## Features

- **In-browser editor:** Monaco (the VS Code editor) with starter code, drafts saved per problem, and bookmarks.
- **Run vs. Submit:** *Run* checks your code against the sample cases and saves nothing. *Submit* judges it against every test and keeps the result.
- **Live verdicts:** test-by-test progress is streamed to the browser over Server-Sent Events.
- **Real verdicts:** `Accepted`, `Wrong Answer`, `Time Limit Exceeded`, `Memory Limit Exceeded`, `Runtime Error` and `Compile Error`, with runtime and memory measured inside the sandbox.
- **Fair limits:** time limits scale per language (Python gets more time than C++).
- **Fault tolerant:** if a worker crashes mid-job, the job is picked up again automatically.
- **Submission history and stats** per user, plus hints and editorials for each problem.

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

C++ is compiled once per submission in a separate container, not once per test. Runtime and peak memory are measured *inside* the container, so Docker overhead doesn't count against your code. Containers that time out or run out of memory are force-removed.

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
cd apps/worker && bun test                  # verdict logic and checkers (no Docker needed)
cd apps/backend && NODE_ENV=test bun test   # API tests (needs Postgres + Redis + seeded data)
```

---

## Deployment

The app runs on a single server with `docker-compose.prod.yml`: Caddy serves the frontend and HTTPS in front of the API, with PostgreSQL, Redis and the worker alongside it. The worker needs access to the host's Docker daemon, so it can't run on serverless platforms. A manual GitHub Actions workflow builds the images and deploys them over SSH. See [`deploy/`](deploy) and the [workflow](.github/workflows/deploy.yml).
