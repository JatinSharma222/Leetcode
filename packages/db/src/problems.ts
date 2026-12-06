import fs from "fs";
import path from "path";
import { z } from "zod";

/**
 * Problems live in packages/db/problems/<id>/:
 *   problem.json   metadata, limits, checker, hints, editorial
 *   statement.md   description shown to users
 *   tests.json     [{ input, output, sample }] in run order
 *   starter/       solution.{py,js,cpp} stubs shown in the editor
 *   solution/      solution.{py,js,cpp} reference solutions (never served)
 */
export const PROBLEMS_DIR = path.resolve(import.meta.dirname, "../problems");

export const PROBLEM_LANGUAGES = { python: "py", javascript: "js", cpp: "cpp" } as const;
export type ProblemLanguage = keyof typeof PROBLEM_LANGUAGES;

const metadataSchema = z.object({
  title: z.string().min(1),
  difficulty: z.enum(["Easy", "Medium", "Hard"]),
  category: z.string().min(1),
  timeLimitMs: z.number().int().positive().default(2000),
  memoryLimitMb: z.number().int().positive().default(128),
  checker: z.enum(["exact", "tokens", "float"]).default("exact"),
  hints: z.array(z.string()).default([]),
  editorial: z
    .object({
      approach: z.string(),
      timeComplexity: z.string(),
      spaceComplexity: z.string(),
      explanation: z.string(),
    })
    .nullable()
    .default(null),
});

const testsSchema = z
  .array(z.object({ input: z.string(), output: z.string(), sample: z.boolean().default(false) }))
  .min(1, "at least one test case is required")
  .refine((tests) => tests.some((t) => t.sample), "at least one sample test case is required");

export type ProblemMetadata = z.infer<typeof metadataSchema>;
export type ProblemEditorial = NonNullable<ProblemMetadata["editorial"]>;

export interface ProblemDefinition extends ProblemMetadata {
  id: string;
  statement: string;
  tests: z.infer<typeof testsSchema>;
  starters: Record<ProblemLanguage, string>;
  solutions: Partial<Record<ProblemLanguage, string>>;
}

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function readLanguageFiles(dir: string): Partial<Record<ProblemLanguage, string>> {
  const files: Partial<Record<ProblemLanguage, string>> = {};
  for (const [language, ext] of Object.entries(PROBLEM_LANGUAGES) as [ProblemLanguage, string][]) {
    const file = path.join(dir, `solution.${ext}`);
    if (fs.existsSync(file)) files[language] = fs.readFileSync(file, "utf8");
  }
  return files;
}

export function loadProblem(id: string, root = PROBLEMS_DIR): ProblemDefinition {
  if (!ID_PATTERN.test(id)) throw new Error(`Invalid problem id "${id}" (use kebab-case)`);
  const dir = path.join(root, id);
  const where = (file: string) => `${id}/${file}`;

  const metadata = metadataSchema.safeParse(JSON.parse(fs.readFileSync(path.join(dir, "problem.json"), "utf8")));
  if (!metadata.success) throw new Error(`${where("problem.json")}: ${metadata.error.issues[0]?.message}`);

  const tests = testsSchema.safeParse(JSON.parse(fs.readFileSync(path.join(dir, "tests.json"), "utf8")));
  if (!tests.success) throw new Error(`${where("tests.json")}: ${tests.error.issues[0]?.message}`);

  const starters = readLanguageFiles(path.join(dir, "starter"));
  for (const language of Object.keys(PROBLEM_LANGUAGES) as ProblemLanguage[]) {
    if (!starters[language]) throw new Error(`${where("starter")}: missing solution.${PROBLEM_LANGUAGES[language]}`);
  }

  return {
    id,
    ...metadata.data,
    statement: fs.readFileSync(path.join(dir, "statement.md"), "utf8").trim(),
    tests: tests.data,
    starters: starters as Record<ProblemLanguage, string>,
    solutions: readLanguageFiles(path.join(dir, "solution")),
  };
}

export function loadAllProblems(root = PROBLEMS_DIR): ProblemDefinition[] {
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => loadProblem(entry.name, root))
    .sort((a, b) => a.id.localeCompare(b.id));
}
