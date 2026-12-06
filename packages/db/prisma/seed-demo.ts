import { prisma, type SubmissionStatus } from "../src/index";
import { loadAllProblems, PROBLEM_LANGUAGES, type ProblemDefinition, type ProblemLanguage } from "../src/problems";

/**
 * Development-only demo data: users plus a submission history that covers every
 * verdict, language and problem, with per-test results shaped like the worker writes them.
 *
 * Idempotent: demo users are upserted and their submissions are replaced on every run.
 * Real users are never touched. Run `bun run db:seed` first so problems and tests exist.
 *
 * Accepted submissions carry the problem's reference solution so the history reads like real
 * solves; every other verdict carries the starter stub. Note this exposes reference solutions
 * to anyone who signs in as a demo user (the sign-in page pre-fills `demo`).
 */

const DEMO_PASSWORD = "password123";

/** username → roughly how many submissions to generate (0 = a fresh account). */
const DEMO_USERS: Record<string, number> = {
  demo: 70,
  alice: 45,
  bob: 30,
  carol: 22,
  dave: 14,
  erin: 8,
  frank: 3,
  newbie: 0,
};

const TIME_MULTIPLIER: Record<ProblemLanguage, number> = { cpp: 1, javascript: 1.5, python: 2.5 };
const LANGUAGES = Object.keys(PROBLEM_LANGUAGES) as ProblemLanguage[];
const DAY_MS = 24 * 60 * 60 * 1000;

// Deterministic PRNG so every run produces the same history.
let seed = 0x5eed;
function random() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
}
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
const between = (min: number, max: number) => Math.floor(min + random() * (max - min + 1));

const STATUS_WEIGHTS: [SubmissionStatus, number][] = [
  ["Accepted", 40],
  ["WrongAnswer", 22],
  ["TLE", 8],
  ["MLE", 4],
  ["RuntimeError", 10],
  ["CompileError", 10],
  ["InternalError", 3],
];
function pickStatus(): SubmissionStatus {
  const total = STATUS_WEIGHTS.reduce((sum, [, w]) => sum + w, 0);
  let roll = random() * total;
  for (const [status, weight] of STATUS_WEIGHTS) {
    roll -= weight;
    if (roll < 0) return status;
  }
  return "Accepted";
}

const COMPILE_ERRORS: Record<ProblemLanguage, string[]> = {
  cpp: [
    "solution.cpp: In function 'int main()':\nsolution.cpp:14:5: error: expected ';' before 'return'\n   14 |     return 0\n      |     ^~~~~~",
    "solution.cpp:7:12: error: 'unordered_map' was not declared in this scope\n    7 |     unordered_map<int, int> seen;\n      |     ^~~~~~~~~~~~~",
    "solution.cpp:9:20: error: cannot convert 'std::vector<int>' to 'int' in return\n    9 |         return result;\n      |                ^~~~~~",
  ],
  python: [
    '  File "solution.py", line 6\n    for i in range(n)\n                     ^\nSyntaxError: expected \':\'',
    '  File "solution.py", line 8\n    return result\n    ^\nIndentationError: unexpected indent',
  ],
  javascript: [
    "/sandbox/solution.js:5\n    const seen = new Map(;\n                         ^\n\nSyntaxError: Unexpected token ';'",
    "/sandbox/solution.js:9\n  }\n  ^\n\nSyntaxError: Unexpected token '}'",
  ],
};

const RUNTIME_ERRORS: Record<ProblemLanguage, string[]> = {
  cpp: [
    "Segmentation fault (core dumped)",
    "terminate called after throwing an instance of 'std::out_of_range'\n  what():  vector::_M_range_check: __n (which is 5) >= this->size() (which is 5)",
  ],
  python: [
    'Traceback (most recent call last):\n  File "solution.py", line 21, in <module>\n    main()\n  File "solution.py", line 12, in solve\n    return nums[i + 1]\nIndexError: list index out of range',
    'Traceback (most recent call last):\n  File "solution.py", line 9, in solve\n    best = max(best, memo[key])\nKeyError: (3, 0)',
    "RecursionError: maximum recursion depth exceeded in comparison",
  ],
  javascript: [
    "/sandbox/solution.js:8\n    return nums[i].value;\n                   ^\n\nTypeError: Cannot read properties of undefined (reading 'value')",
    "RangeError: Maximum call stack size exceeded",
  ],
};

const INTERNAL_ERRORS = [
  "Evaluation was interrupted. Please submit again.",
  "Evaluation timed out. Please submit again.",
  "Worker runtime error: Cannot connect to the Docker daemon at unix:///var/run/docker.sock.",
];

const BASE_MEMORY_KB: Record<ProblemLanguage, number> = { cpp: 3_400, python: 9_800, javascript: 42_000 };
const BASE_TIME_MS: Record<ProblemLanguage, number> = { cpp: 4, python: 28, javascript: 46 };

function demoCode(problem: ProblemDefinition, language: ProblemLanguage, status: SubmissionStatus) {
  if (status === "Accepted") {
    const solution = problem.solutions[language];
    if (!solution) throw new Error(`${problem.id} has no reference solution.${PROBLEM_LANGUAGES[language]}`);
    return solution;
  }
  return problem.starters[language];
}

/** A plausible wrong output: an off-by-one variant of the expected answer. */
function wrongOutput(expected: string) {
  const trimmed = expected.trim();
  if (/^-?\d+$/.test(trimmed)) return String(Number(trimmed) + pick([-1, 1, 2]));
  if (trimmed === "true") return "false";
  if (trimmed === "false") return "true";
  const tokens = trimmed.split(/\s+/);
  return tokens.length > 1 ? tokens.slice().reverse().join(" ") : `${trimmed}0`;
}

interface TestRow {
  id: string;
  expectedOutput: string;
}

interface ResultRow {
  testCaseId: string;
  passed: boolean;
  actualOutput: string;
  timedOut: boolean;
  timeMs: number | null;
  memoryKb: number | null;
}

function buildResults(
  status: SubmissionStatus,
  tests: TestRow[],
  language: ProblemLanguage,
  timeLimitMs: number,
  memoryLimitMb: number,
): { results: ResultRow[]; output: string } {
  const pass = (t: TestRow): ResultRow => ({
    testCaseId: t.id,
    passed: true,
    actualOutput: t.expectedOutput.trim(),
    timedOut: false,
    timeMs: BASE_TIME_MS[language] + between(0, 30),
    memoryKb: BASE_MEMORY_KB[language] + between(0, 2_000),
  });

  if (status === "Accepted") {
    const results = tests.map(pass);
    return { results, output: results[results.length - 1]?.actualOutput ?? "" };
  }

  // Fatal verdicts stop at the first failing case; earlier cases passed.
  const failAt = between(0, tests.length - 1);
  const passed = tests.slice(0, failAt).map(pass);
  const failing = tests[failAt]!;

  switch (status) {
    case "WrongAnswer": {
      // Not fatal: every case runs, some later ones may pass.
      const actual = wrongOutput(failing.expectedOutput);
      const rest = tests.slice(failAt + 1).map((t) =>
        random() < 0.5 ? pass(t) : { ...pass(t), passed: false, actualOutput: wrongOutput(t.expectedOutput) },
      );
      return {
        results: [...passed, { ...pass(failing), passed: false, actualOutput: actual }, ...rest],
        output: actual,
      };
    }
    case "TLE": {
      const limit = Math.round(timeLimitMs * TIME_MULTIPLIER[language]);
      return {
        results: [
          ...passed,
          { ...pass(failing), passed: false, actualOutput: "", timedOut: true, timeMs: limit + between(1, 400) },
        ],
        output: "",
      };
    }
    case "MLE": {
      const message = `Memory Limit Exceeded (${memoryLimitMb}MB)`;
      return {
        results: [
          ...passed,
          { ...pass(failing), passed: false, actualOutput: message, memoryKb: memoryLimitMb * 1024 },
        ],
        output: message,
      };
    }
    case "RuntimeError": {
      const message = pick(RUNTIME_ERRORS[language]);
      return {
        results: [...passed, { ...pass(failing), passed: false, actualOutput: message }],
        output: message,
      };
    }
    default:
      throw new Error(`buildResults does not handle ${status}`);
  }
}

async function main() {
  const problems = loadAllProblems();
  const questions = await prisma.question.findMany({
    select: {
      id: true,
      timeLimitMs: true,
      memoryLimitMb: true,
      testCases: { orderBy: { order: "asc" }, select: { id: true, expectedOutput: true } },
    },
  });
  const seeded = problems.filter((p) => questions.some((q) => q.id === p.id && q.testCases.length > 0));
  if (seeded.length === 0) throw new Error("No problems with test cases found. Run `bun run db:seed` first.");

  const passwordHash = await Bun.password.hash(DEMO_PASSWORD, { algorithm: "bcrypt", cost: 10 });
  const counts: Partial<Record<SubmissionStatus, number>> = {};
  let totalSubmissions = 0;

  for (const [username, target] of Object.entries(DEMO_USERS)) {
    const user = await prisma.user.upsert({
      where: { username },
      update: { password: passwordHash },
      create: { username, password: passwordHash },
    });
    // Results cascade with their submission.
    await prisma.submission.deleteMany({ where: { userId: user.id } });

    // Each user focuses on a subset of problems, like real practice.
    const focus = seeded.filter(() => random() < 0.75);
    const pool = focus.length > 0 ? focus : seeded;
    const favoriteLanguage = pick(LANGUAGES);

    for (let i = 0; i < target; i++) {
      const problem = pick(pool);
      const question = questions.find((q) => q.id === problem.id)!;
      const language = random() < 0.7 ? favoriteLanguage : pick(LANGUAGES);
      const status = pickStatus();
      const createdAt = new Date(Date.now() - random() * 60 * DAY_MS);
      const totalCount = question.testCases.length;

      let output: string;
      let results: ResultRow[] = [];
      if (status === "CompileError") output = pick(COMPILE_ERRORS[language]);
      else if (status === "InternalError") output = pick(INTERNAL_ERRORS);
      else
        ({ results, output } = buildResults(
          status,
          question.testCases,
          language,
          question.timeLimitMs,
          question.memoryLimitMb,
        ));

      const times = results.map((r) => r.timeMs).filter((t): t is number => t !== null);
      const memories = results.map((r) => r.memoryKb).filter((m): m is number => m !== null);

      await prisma.submission.create({
        data: {
          userId: user.id,
          questionId: problem.id,
          language,
          code: demoCode(problem, language, status),
          status,
          output,
          passedCount: results.filter((r) => r.passed).length,
          totalCount: status === "InternalError" ? 0 : totalCount,
          timeMs: times.length > 0 ? Math.max(...times) : null,
          memoryKb: memories.length > 0 ? Math.max(...memories) : null,
          createdAt,
          results: { create: results },
        },
      });
      counts[status] = (counts[status] ?? 0) + 1;
      totalSubmissions++;
    }
    console.log(`✓ ${username.padEnd(8)} ${target} submissions`);
  }

  console.log(`\n${totalSubmissions} submissions across ${seeded.length} problems:`);
  for (const [status, count] of Object.entries(counts)) console.log(`  ${status.padEnd(14)} ${count}`);
  console.log(`\nSign in as any of: ${Object.keys(DEMO_USERS).join(", ")} (password: ${DEMO_PASSWORD})`);
}

main()
  .then(() => console.log("\nDemo data seeded."))
  .catch((err) => {
    console.error("Demo seeding error:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
