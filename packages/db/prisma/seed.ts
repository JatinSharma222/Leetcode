import { Prisma, prisma } from "../src/index";
import { loadAllProblems, type ProblemDefinition } from "../src/problems";

/**
 * Syncs problems from packages/db/problems into the database.
 * Test cases are only replaced when they changed, because deleting them
 * cascades to the per-test results of past submissions.
 */
async function syncTests(problem: ProblemDefinition): Promise<"unchanged" | "replaced"> {
  const desired = problem.tests.map((t, order) => ({
    input: t.input,
    expectedOutput: t.output,
    isSample: t.sample,
    order,
  }));

  const existing = await prisma.testCase.findMany({
    where: { questionId: problem.id },
    orderBy: { order: "asc" },
    select: { input: true, expectedOutput: true, isSample: true, order: true },
  });

  if (JSON.stringify(existing) === JSON.stringify(desired)) return "unchanged";

  await prisma.$transaction([
    prisma.testCase.deleteMany({ where: { questionId: problem.id } }),
    prisma.testCase.createMany({ data: desired.map((t) => ({ ...t, questionId: problem.id })) }),
  ]);
  return "replaced";
}

async function main() {
  const problems = loadAllProblems();
  console.log(`Seeding ${problems.length} problems...`);

  for (const problem of problems) {
    const data = {
      title: problem.title,
      description: problem.statement,
      difficulty: problem.difficulty,
      category: problem.category,
      starterTemplates: problem.starters,
      hints: problem.hints,
      editorial: problem.editorial ?? Prisma.DbNull,
      timeLimitMs: problem.timeLimitMs,
      memoryLimitMb: problem.memoryLimitMb,
      checker: problem.checker,
    };

    await prisma.question.upsert({
      where: { id: problem.id },
      update: data,
      create: { id: problem.id, ...data },
    });
    const tests = await syncTests(problem);

    console.log(`✓ [${problem.difficulty}] ${problem.title} — ${problem.tests.length} tests (${tests})`);
  }
}

main()
  .then(() => console.log("\nDatabase seeding completed successfully!"))
  .catch((err) => {
    console.error("Seeding error:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
