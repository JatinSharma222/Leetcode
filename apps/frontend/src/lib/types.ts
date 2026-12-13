export type SubmissionStatus =
  | "Processing"
  | "Accepted"
  | "WrongAnswer"
  | "TLE"
  | "MLE"
  | "CompileError"
  | "RuntimeError"
  | "InternalError";

export type DifficultyLevel = "Easy" | "Medium" | "Hard";

export interface PaginationMetadata {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface TestCase {
  id: string;
  questionId: string;
  input: string;
  expectedOutput: string;
  isSample: boolean;
  order: number;
}

export interface ProblemEditorial {
  approach: string;
  timeComplexity: string;
  spaceComplexity: string;
  explanation: string;
}

export interface Question {
  id: string;
  title: string;
  description: string;
  difficulty?: DifficultyLevel;
  category?: string | null;
  createdAt?: string;
  timeLimitMs?: number;
  memoryLimitMb?: number;
  checker?: "exact" | "tokens" | "float";
  /** Starter stubs keyed by language */
  starterTemplates?: Partial<Record<string, string>> | null;
  hints?: string[];
  editorial?: ProblemEditorial | null;
  testCases?: TestCase[];
  _count?: {
    submissions: number;
    testCases: number;
  };
}

export interface Submission {
  id: string;
  questionId: string;
  userId: string;
  code: string;
  language: string;
  status: SubmissionStatus;
  output?: string | null;
  passedCount: number;
  totalCount: number;
  /** Slowest test runtime in ms, when measured */
  timeMs?: number | null;
  /** Highest peak memory in KB, when measured */
  memoryKb?: number | null;
  createdAt: string;
  question?: {
    id: string;
    title: string;
    difficulty?: DifficultyLevel;
  };
}

export interface SubmissionResultRecord {
  id: string;
  testCaseId: string;
  passed: boolean;
  timedOut: boolean;
  timeMs?: number | null;
  memoryKb?: number | null;
  actualOutput: string | null;
  testCase: {
    id: string;
    isSample: boolean;
    input?: string;
    expectedOutput?: string;
  };
}

export interface SubmissionDetail extends Submission {
  results: SubmissionResultRecord[];
}

export interface RunResultCase {
  input: string;
  expectedOutput: string;
  actualOutput: string;
  error: string;
  passed: boolean;
  timedOut: boolean;
  durationMs: number;
  memoryKb?: number | null;
}

export interface RunResultResponse {
  runId: string;
  status: Exclude<SubmissionStatus, "Processing">;
  durationMs: number;
  output?: string;
  error?: string;
  executionTimeMs?: number;
  memoryKb?: number | null;
  cases: RunResultCase[];
}

export interface SubmissionCaseResult {
  passed: boolean;
  timedOut: boolean;
  timeMs?: number | null;
  memoryKb?: number | null;
}

export type SubmissionStreamEvent =
  | { type: "compiling" }
  | {
      type: "testcase";
      current: number;
      total: number;
      passed: boolean;
      durationMs: number;
      memoryKb?: number | null;
    }
  | {
      type: "completed";
      status: SubmissionStatus;
      passedCount?: number;
      totalCount?: number;
      output?: string;
      error?: string;
      timeMs?: number | null;
      memoryKb?: number | null;
      cases?: SubmissionCaseResult[];
      submission?: Submission;
    };

export interface QuestionListResult {
  questions: Question[];
  pagination: PaginationMetadata;
}

export interface SubmissionListResult {
  submissions: Submission[];
  pagination: PaginationMetadata;
}

export interface UserStats {
  totalSubmissions: number;
  acceptedSubmissions: number;
  acceptanceRate: number;
  solvedQuestionIds: string[];
  attemptedQuestionIds: string[];
  solvedCount: number;
  attemptedCount: number;
  totalQuestions: number;
  difficulty: Record<DifficultyLevel, { solved: number; total: number }>;
  activity: Record<string, number>;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  recent7Days: Array<{ date: string; count: number }>;
  languageCounts: Record<string, number>;
  recentSubmissions: number;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  solved: number;
  difficulty: Record<DifficultyLevel, number>;
  submissions: number;
  acceptanceRate: number;
}

export interface LeaderboardResult {
  users: LeaderboardEntry[];
  /** The signed-in user's own row, or null if they haven't solved anything yet. */
  me: LeaderboardEntry | null;
  totalQuestions: number;
  pagination: PaginationMetadata;
}

export interface SolvedProblem {
  questionId: string;
  title: string;
  difficulty: DifficultyLevel;
  language: string;
  solvedAt: string;
}

export interface UserProfile {
  username: string;
  /** Leaderboard position, or null if they haven't solved anything yet. */
  rank: number | null;
  stats: UserStats;
  recentSolved: SolvedProblem[];
}
