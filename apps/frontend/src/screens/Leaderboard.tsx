import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { AlertCircle, ChevronRight, Trophy } from "lucide-react";

import Navbar from "@/components/ui/Navbar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/AuthContext";
import { fetchLeaderboard } from "@/lib/api";
import type { DifficultyLevel, LeaderboardEntry, LeaderboardResult } from "@/lib/types";
import { DIFFICULTY_META, getInitials } from "@/lib/ui";
import { usePageTitle } from "@/lib/usePageTitle";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;
const DIFFICULTIES = Object.keys(DIFFICULTY_META) as DifficultyLevel[];

function DifficultyBreakdown({ entry }: { entry: LeaderboardEntry }) {
  return (
    <span className="flex items-center gap-2.5 text-[13px] tabular-nums">
      {DIFFICULTIES.map((level) => (
        <span key={level} className={DIFFICULTY_META[level].textClass}>
          <span className="sr-only">{level} </span>
          <span aria-hidden="true">{level[0]} </span>
          {entry.difficulty[level]}
        </span>
      ))}
    </span>
  );
}

function RankBadge({ rank }: { rank: number }) {
  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums",
        rank <= 3 ? "bg-navy text-white" : "bg-fill text-ink-secondary",
      )}
    >
      {rank}
    </span>
  );
}

function LeaderboardRow({ entry, isMe }: { entry: LeaderboardEntry; isMe: boolean }) {
  return (
    <li className="group">
      <Link
        to={`/u/${encodeURIComponent(entry.username)}`}
        aria-current={isMe ? "true" : undefined}
        className={cn(
          "flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-white/50 focus-visible:bg-white/60 focus-visible:outline-none",
          isMe && "bg-white/55",
        )}
      >
        <RankBadge rank={entry.rank} />

        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-ocean to-navy text-[12px] font-semibold text-white">
          {getInitials(entry.username)}
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium text-ink">
            {entry.username}
            {isMe ? <span className="ml-2 text-[13px] font-normal text-ocean-ink">You</span> : null}
          </span>
          <span className="mt-0.5 block">
            <DifficultyBreakdown entry={entry} />
          </span>
        </span>

        <span className="hidden w-24 shrink-0 text-right text-[13px] text-ink-muted sm:block">
          {Math.round(entry.acceptanceRate)}% accepted
        </span>
        <span className="w-20 shrink-0 text-right">
          <span className="block text-[17px] font-semibold tabular-nums text-ink">{entry.solved}</span>
          <span className="block text-xs text-ink-muted">solved</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted/60 transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

function YourPosition({ result }: { result: LeaderboardResult }) {
  const { me, totalQuestions, pagination } = result;
  return (
    <Card className="mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
      {me ? (
        <div>
          <p className="text-sm text-ink-muted">Your position</p>
          <p className="mt-0.5 text-[22px] font-semibold tracking-[-0.02em] text-ink">
            #{me.rank}
            <span className="ml-2 text-[15px] font-normal text-ink-secondary">
              of {pagination.total} · {me.solved} of {totalQuestions} solved
            </span>
          </p>
        </div>
      ) : (
        <div>
          <p className="text-[15px] font-medium text-ink">You're not on the board yet</p>
          <p className="mt-0.5 text-sm text-ink-muted">Solve any problem to get a rank.</p>
        </div>
      )}
      <Button variant={me ? "secondary" : "primary"} asChild>
        <Link to="/">{me ? "Keep solving" : "Pick a problem"}</Link>
      </Button>
    </Card>
  );
}

export default function Leaderboard() {
  usePageTitle("Leaderboard");
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<LeaderboardResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(await fetchLeaderboard({ page, limit: PAGE_SIZE }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="min-h-dvh">
      <Navbar />

      <main className="mx-auto w-full max-w-[900px] px-4 pb-20 pt-10 sm:px-6">
        <header className="mb-8">
          <h1 className="text-[34px] font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[40px]">
            Leaderboard
          </h1>
          <p className="mt-2 text-[17px] text-ink-secondary">
            Ranked by problems solved. Ties go to whoever got there first.
          </p>
        </header>

        {result && !error ? <YourPosition result={result} /> : null}

        <Card>
          {error ? (
            <div className="flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
                <div>
                  <p className="text-[15px] font-medium text-ink">Couldn't load the leaderboard</p>
                  <p className="mt-0.5 text-sm text-ink-muted">{error}</p>
                </div>
              </div>
              <Button onClick={load}>Try again</Button>
            </div>
          ) : loading && !result ? (
            <ul aria-label="Loading leaderboard" className="divide-y divide-hairline">
              {Array.from({ length: 6 }).map((_, index) => (
                <li key={index} className="flex items-center gap-4 px-5 py-4">
                  <Skeleton className="h-8 w-8 rounded-full" />
                  <Skeleton className="h-9 w-9 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <Skeleton className="h-6 w-10" />
                </li>
              ))}
            </ul>
          ) : result && result.users.length === 0 ? (
            <EmptyState
              icon={Trophy}
              title="No one has solved a problem yet"
              description="Be the first name on the board."
            />
          ) : result ? (
            <ol aria-label="Ranked users" className={cn("divide-y divide-hairline", loading && "opacity-60")}>
              {result.users.map((entry) => (
                <LeaderboardRow key={entry.username} entry={entry} isMe={entry.username === user?.username} />
              ))}
            </ol>
          ) : null}
        </Card>

        {result && result.pagination.totalPages > 1 ? (
          <Pagination
            className="mt-6"
            page={page}
            totalPages={result.pagination.totalPages}
            onPageChange={setPage}
          />
        ) : null}
      </main>
    </div>
  );
}
