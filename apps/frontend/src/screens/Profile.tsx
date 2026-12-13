import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { AlertCircle, ArrowLeft, CheckCircle2, ChevronRight, UserRoundX } from "lucide-react";

import Navbar from "@/components/ui/Navbar";
import ActivityHeatmap from "@/components/ui/ActivityHeatmap";
import StatsOverview from "@/components/ui/StatsOverview";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/AuthContext";
import { fetchUserProfile } from "@/lib/api";
import type { UserProfile } from "@/lib/types";
import { formatRelativeTime, getDifficultyMeta, getInitials, getLanguageLabel } from "@/lib/ui";
import { usePageTitle } from "@/lib/usePageTitle";
import { cn } from "@/lib/utils";

function RecentlySolved({ profile }: { profile: UserProfile }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle>Recently solved</CardTitle>
      </CardHeader>
      {profile.recentSolved.length === 0 ? (
        <p className="px-6 pb-6 text-sm text-ink-muted">Nothing solved yet.</p>
      ) : (
        <ul className="divide-y divide-hairline border-t border-hairline">
          {profile.recentSolved.map((solve) => {
            const difficulty = getDifficultyMeta(solve.difficulty);
            return (
              <li key={solve.questionId} className="group">
                <Link
                  to={`/problem/${solve.questionId}`}
                  className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-white/50 focus-visible:bg-white/60 focus-visible:outline-none"
                >
                  <CheckCircle2 className="h-5 w-5 shrink-0 fill-success text-white" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-ink">{solve.title}</span>
                    <span className="mt-0.5 block truncate text-[13px] text-ink-muted">
                      <span className={cn("font-medium", difficulty.textClass)}>{difficulty.label}</span>
                      {" · "}
                      {getLanguageLabel(solve.language)}
                    </span>
                  </span>
                  <span className="hidden shrink-0 text-[13px] text-ink-muted sm:block">
                    {formatRelativeTime(solve.solvedAt)}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted/60 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export default function Profile() {
  const { username = "" } = useParams();
  const { user } = useAuth();
  const isMe = user?.username === username;
  usePageTitle(username);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const result = await fetchUserProfile(username);
      setProfile(result);
      setNotFound(result === null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    load();
  }, [load]);

  const rankText = profile
    ? profile.rank === null
      ? "Not ranked yet"
      : `Rank #${profile.rank}`
    : "";

  return (
    <div className="min-h-dvh">
      <Navbar />

      <main className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6">
        <Link
          to="/leaderboard"
          className="mb-6 inline-flex items-center gap-1.5 rounded-full text-sm text-ink-secondary transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
          Leaderboard
        </Link>

        {notFound ? (
          <Card>
            <EmptyState
              icon={UserRoundX}
              title="No one here by that name"
              description={`There's no user called "${username}".`}
              action={
                <Button size="sm" asChild>
                  <Link to="/leaderboard">Back to the leaderboard</Link>
                </Button>
              }
            />
          </Card>
        ) : error ? (
          <Card className="flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
              <div>
                <p className="text-[15px] font-medium text-ink">Couldn't load this profile</p>
                <p className="mt-0.5 text-sm text-ink-muted">{error}</p>
              </div>
            </div>
            <Button onClick={load}>Try again</Button>
          </Card>
        ) : (
          <>
            <header className="mb-8 flex items-center gap-5">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-ocean to-navy text-[22px] font-semibold text-white">
                {getInitials(username)}
              </span>
              <div className="min-w-0">
                <h1 className="truncate text-[34px] font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[40px]">
                  {username}
                  {isMe ? <span className="ml-3 text-[17px] font-normal text-ocean-ink">You</span> : null}
                </h1>
                {loading && !profile ? (
                  <Skeleton className="mt-2 h-4 w-28" />
                ) : (
                  <p className="mt-1 text-[17px] text-ink-secondary">{rankText}</p>
                )}
              </div>
            </header>

            <StatsOverview
              stats={profile?.stats ?? null}
              loading={loading && !profile}
              label={isMe ? "Your progress" : `${username}'s progress`}
            />

            <section aria-label="Recently solved" className="mt-10">
              {profile ? <RecentlySolved profile={profile} /> : <Skeleton className="h-64 rounded-2xl" />}
            </section>

            <section aria-label="Activity" className="mt-10">
              {profile ? (
                <ActivityHeatmap
                  activity={profile.stats.activity}
                  totalSubmissions={profile.stats.totalSubmissions}
                  activeDays={profile.stats.activeDays}
                />
              ) : (
                <Skeleton className="h-48 rounded-2xl" />
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
