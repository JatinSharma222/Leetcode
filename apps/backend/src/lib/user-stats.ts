import { prisma } from "@repo/db";

type Difficulty = "Easy" | "Medium" | "Hard";

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shiftDate(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

/** Solved counts, acceptance, streaks and daily activity for one user. */
export async function computeUserStats(userId: string) {
  const [submissions, questions] = await Promise.all([
    prisma.submission.findMany({
      where: { userId },
      select: {
        questionId: true,
        status: true,
        language: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.question.findMany({
      select: {
        id: true,
        difficulty: true,
      },
    }),
  ]);

  const acceptedSubmissions = submissions.filter((submission) => submission.status === "Accepted");
  const solvedQuestionIds = [...new Set(acceptedSubmissions.map((submission) => submission.questionId))];
  const attemptedQuestionIds = [...new Set(submissions.map((submission) => submission.questionId))];

  const difficultyTotals: Record<Difficulty, number> = {
    Easy: 0,
    Medium: 0,
    Hard: 0,
  };
  const questionDifficulty = new Map<string, Difficulty>();

  for (const question of questions) {
    const difficulty = question.difficulty as Difficulty;
    questionDifficulty.set(question.id, difficulty);
    difficultyTotals[difficulty] += 1;
  }

  const difficultySolved: Record<Difficulty, number> = {
    Easy: 0,
    Medium: 0,
    Hard: 0,
  };

  for (const questionId of solvedQuestionIds) {
    const difficulty = questionDifficulty.get(questionId);
    if (difficulty) {
      difficultySolved[difficulty] += 1;
    }
  }

  const activity: Record<string, number> = {};
  const languageCounts: Record<string, number> = {};
  for (const submission of submissions) {
    const key = toDateKey(submission.createdAt);
    activity[key] = (activity[key] ?? 0) + 1;
    languageCounts[submission.language] = (languageCounts[submission.language] ?? 0) + 1;
  }

  const activeDays = Object.keys(activity).length;
  const sortedDays = Object.keys(activity).sort();

  let longestStreak = 0;
  let runningStreak = 0;
  let previousDate: Date | null = null;
  for (const key of sortedDays) {
    const currentDate = new Date(`${key}T00:00:00.000Z`);
    if (previousDate && toDateKey(shiftDate(previousDate, 1)) === key) {
      runningStreak += 1;
    } else {
      runningStreak = 1;
    }
    longestStreak = Math.max(longestStreak, runningStreak);
    previousDate = currentDate;
  }

  const today = new Date();
  const todayKey = toDateKey(today);
  let streakCursor = activity[todayKey] ? today : shiftDate(today, -1);
  let currentStreak = 0;
  while (activity[toDateKey(streakCursor)]) {
    currentStreak += 1;
    streakCursor = shiftDate(streakCursor, -1);
  }

  const recent7Days = Array.from({ length: 7 }, (_, index) => {
    const date = shiftDate(today, index - 6);
    const key = toDateKey(date);
    return { date: key, count: activity[key] ?? 0 };
  });

  const sevenDaysAgo = shiftDate(today, -7);
  const recentSubmissions = submissions.filter(
    (submission) => submission.createdAt >= sevenDaysAgo,
  ).length;

  const acceptanceRate =
    submissions.length > 0
      ? Math.round((acceptedSubmissions.length / submissions.length) * 1000) / 10
      : 0;

  return {
    totalSubmissions: submissions.length,
    acceptedSubmissions: acceptedSubmissions.length,
    acceptanceRate,
    solvedQuestionIds,
    attemptedQuestionIds,
    solvedCount: solvedQuestionIds.length,
    attemptedCount: attemptedQuestionIds.length,
    totalQuestions: questions.length,
    difficulty: {
      Easy: { solved: difficultySolved.Easy, total: difficultyTotals.Easy },
      Medium: { solved: difficultySolved.Medium, total: difficultyTotals.Medium },
      Hard: { solved: difficultySolved.Hard, total: difficultyTotals.Hard },
    },
    activity,
    activeDays,
    currentStreak,
    longestStreak,
    recent7Days,
    languageCounts,
    recentSubmissions,
  };
}
