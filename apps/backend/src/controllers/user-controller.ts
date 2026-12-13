import type { Request, Response } from "express";
import { Prisma, prisma } from "@repo/db";
import { computeUserStats } from "../lib/user-stats";

interface RankedRow {
  userId: string;
  username: string;
  rank: number;
  solved: number;
  easy: number;
  medium: number;
  hard: number;
  submissions: number;
  accepted: number;
}

/**
 * Every user with at least one solved problem, ranked by distinct problems
 * solved; ties go to whoever reached that count first.
 */
const RANKING = Prisma.sql`
  WITH first_solves AS (
    SELECT "userId", "questionId", MIN("createdAt") AS solved_at
    FROM "Submission"
    WHERE status = 'Accepted'
    GROUP BY "userId", "questionId"
  ),
  per_user AS (
    SELECT f."userId",
           COUNT(*)::int AS solved,
           (COUNT(*) FILTER (WHERE q.difficulty = 'Easy'))::int AS easy,
           (COUNT(*) FILTER (WHERE q.difficulty = 'Medium'))::int AS medium,
           (COUNT(*) FILTER (WHERE q.difficulty = 'Hard'))::int AS hard,
           MAX(f.solved_at) AS reached_at
    FROM first_solves f
    JOIN "Question" q ON q.id = f."questionId"
    GROUP BY f."userId"
  ),
  submission_counts AS (
    SELECT "userId",
           COUNT(*)::int AS submissions,
           (COUNT(*) FILTER (WHERE status = 'Accepted'))::int AS accepted
    FROM "Submission"
    GROUP BY "userId"
  )
  SELECT u.id AS "userId", u.username,
         (ROW_NUMBER() OVER (ORDER BY p.solved DESC, p.reached_at ASC, u.username ASC))::int AS rank,
         p.solved, p.easy, p.medium, p.hard, c.submissions, c.accepted
  FROM per_user p
  JOIN "User" u ON u.id = p."userId"
  JOIN submission_counts c ON c."userId" = p."userId"
`;

/** Public shape of a ranked user: no internal ids. */
function toEntry(row: RankedRow) {
  return {
    rank: row.rank,
    username: row.username,
    solved: row.solved,
    difficulty: { Easy: row.easy, Medium: row.medium, Hard: row.hard },
    submissions: row.submissions,
    acceptanceRate: row.submissions > 0 ? Math.round((row.accepted / row.submissions) * 1000) / 10 : 0,
  };
}

export const getLeaderboard = async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 25));
    const offset = (page - 1) * limit;
    const userId = req.user?.userId;

    const [rows, [count], mine, totalQuestions] = await Promise.all([
      prisma.$queryRaw<RankedRow[]>`
        SELECT * FROM (${RANKING}) ranked ORDER BY rank LIMIT ${limit} OFFSET ${offset}`,
      prisma.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS total FROM (${RANKING}) ranked`,
      userId
        ? prisma.$queryRaw<RankedRow[]>`SELECT * FROM (${RANKING}) ranked WHERE "userId" = ${userId}`
        : Promise.resolve([]),
      prisma.question.count(),
    ]);

    const total = count?.total ?? 0;
    res.status(200).json({
      users: rows.map(toEntry),
      me: mine[0] ? toEntry(mine[0]) : null,
      totalQuestions,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    console.error("getLeaderboard error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
};

const RECENT_SOLVED_LIMIT = 10;

export const getUserProfile = async (req: Request, res: Response) => {
  try {
    const username = req.params.username;
    if (!username || typeof username !== "string") {
      return res.status(400).json({ message: "Username is required" });
    }

    const user = await prisma.user.findUnique({ where: { username }, select: { id: true, username: true } });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const [stats, ranked, firstSolves] = await Promise.all([
      computeUserStats(user.id),
      prisma.$queryRaw<RankedRow[]>`SELECT * FROM (${RANKING}) ranked WHERE "userId" = ${user.id}`,
      // The first accepted submission for each problem: when it was solved, and in which language.
      prisma.submission.findMany({
        where: { userId: user.id, status: "Accepted" },
        distinct: ["questionId"],
        orderBy: { createdAt: "asc" },
        select: {
          language: true,
          createdAt: true,
          question: { select: { id: true, title: true, difficulty: true } },
        },
      }),
    ]);

    const recentSolved = firstSolves
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, RECENT_SOLVED_LIMIT)
      .map((solve) => ({
        questionId: solve.question.id,
        title: solve.question.title,
        difficulty: solve.question.difficulty,
        language: solve.language,
        solvedAt: solve.createdAt,
      }));

    res.status(200).json({
      profile: {
        username: user.username,
        rank: ranked[0]?.rank ?? null,
        stats,
        recentSolved,
      },
    });
  } catch (err) {
    console.error("getUserProfile error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
};
