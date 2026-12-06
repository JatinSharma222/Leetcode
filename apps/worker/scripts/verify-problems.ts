/**
 * Runs every problem's reference solutions and starter stubs through the
 * sandbox. Solutions must be Accepted on all tests; starters must run
 * cleanly (no compile/runtime error or timeout) but must not be Accepted.
 *
 *   bun run problems:verify [problem-id ...]
 */
import { loadAllProblems, loadProblem, PROBLEM_LANGUAGES, type ProblemLanguage } from "@repo/db/problems";
import { evaluateCase, overallVerdict, type CaseOutcome } from "../src/judge";
import { cleanupSession, prepareExecution, runTestInSession, verifyDockerEnvironment } from "../src/sandbox";

type Problem = ReturnType<typeof loadProblem>;

async function judge(problem: Problem, language: ProblemLanguage, code: string) {
  const session = await prepareExecution(language, code, problem);
  try {
    if (session.compileError) return { verdict: "CompileError", detail: session.compileError.split("\n")[0] };
    const outcomes: CaseOutcome[] = [];
    for (const [i, test] of problem.tests.entries()) {
      const result = await runTestInSession(session, test.input);
      const outcome = evaluateCase(result, test.output, {
        checker: problem.checker,
        timeLimitMs: session.timeLimitMs,
      });
      outcomes.push(outcome);
      if (!outcome.passed) {
        const detail = outcome.runtimeError
          ? result.error.trim().split("\n").at(-1)
          : `test ${i + 1}: expected ${JSON.stringify(test.output)}, got ${JSON.stringify(result.output.trim().slice(0, 60))}`;
        return { verdict: overallVerdict(outcomes), detail };
      }
    }
    return { verdict: overallVerdict(outcomes), detail: "" };
  } finally {
    await cleanupSession(session);
  }
}

await verifyDockerEnvironment();
const ids = process.argv.slice(2);
const problems = ids.length > 0 ? ids.map((id) => loadProblem(id)) : loadAllProblems();
let failures = 0;

for (const problem of problems) {
  for (const language of Object.keys(PROBLEM_LANGUAGES) as ProblemLanguage[]) {
    const solution = problem.solutions[language];
    if (solution) {
      const { verdict, detail } = await judge(problem, language, solution);
      const ok = verdict === "Accepted";
      if (!ok) failures++;
      console.log(`${ok ? "✓" : "✗"} ${problem.id} solution.${PROBLEM_LANGUAGES[language]}: ${verdict} ${detail}`);
    } else {
      console.log(`- ${problem.id} solution.${PROBLEM_LANGUAGES[language]}: no reference solution`);
    }

    const { verdict, detail } = await judge(problem, language, problem.starters[language]);
    const ok = verdict === "WrongAnswer";
    if (!ok) failures++;
    console.log(`${ok ? "✓" : "✗"} ${problem.id} starter.${PROBLEM_LANGUAGES[language]}: ${verdict}${ok ? "" : ` ${detail}`}`);
  }
}

console.log(failures === 0 ? "\nAll problems verified." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
