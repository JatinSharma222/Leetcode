import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Circle,
  CircleDashed,
  Search,
  Shuffle,
  Star,
} from "lucide-react";
import { toast } from "sonner";

import Navbar from "@/components/ui/Navbar";
import StatsOverview from "@/components/ui/StatsOverview";
import ActivityHeatmap from "@/components/ui/ActivityHeatmap";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  fetchAllQuestions,
  fetchSubmissionStats,
  getBookmarkedProblemIds,
  toggleBookmarkedProblem,
} from "@/lib/api";
import type { DifficultyLevel, Question, UserStats } from "@/lib/types";
import { getDifficultyMeta, getModifierKey } from "@/lib/ui";
import { usePageTitle } from "@/lib/usePageTitle";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";

type DifficultyFilter = "All" | DifficultyLevel;
type StatusFilter = "All" | "Solved" | "Unsolved" | "Bookmarked";

const DIFFICULTY_OPTIONS: DifficultyFilter[] = ["All", "Easy", "Medium", "Hard"];

export default function Dashboard() {
  usePageTitle("Problems");

  const navigate = useNavigate();
  const { user } = useAuth();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const modifier = getModifierKey();

  const [questions, setQuestions] = useState<Question[]>([]);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>("All");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [categoryFilter, setCategoryFilter] = useState("All");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [questionList, userStats] = await Promise.all([
        fetchAllQuestions(),
        fetchSubmissionStats(),
      ]);
      setQuestions(questionList);
      setStats(userStats);
      setBookmarkedIds(new Set(getBookmarkedProblemIds()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load the problem set.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const solvedQuestionIds = useMemo(
    () => new Set(stats?.solvedQuestionIds ?? []),
    [stats],
  );

  const attemptedQuestionIds = useMemo(
    () => new Set(stats?.attemptedQuestionIds ?? []),
    [stats],
  );

  const questionNumbers = useMemo(
    () => new Map(questions.map((question, index) => [question.id, index + 1])),
    [questions],
  );

  const categories = useMemo(
    () =>
      [...new Set(questions.map((question) => question.category).filter(Boolean) as string[])].sort(
        (a, b) => a.localeCompare(b),
      ),
    [questions],
  );

  const filteredQuestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return questions.filter((question) => {
      if (query) {
        const haystack = [
          question.title,
          question.id,
          question.category ?? "",
          question.difficulty ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      if (difficultyFilter !== "All" && question.difficulty !== difficultyFilter) return false;
      if (categoryFilter !== "All" && question.category !== categoryFilter) return false;

      const isSolved = solvedQuestionIds.has(question.id);
      if (statusFilter === "Solved" && !isSolved) return false;
      if (statusFilter === "Unsolved" && isSolved) return false;
      if (statusFilter === "Bookmarked" && !bookmarkedIds.has(question.id)) return false;

      return true;
    });
  }, [
    questions,
    searchQuery,
    difficultyFilter,
    categoryFilter,
    statusFilter,
    solvedQuestionIds,
    bookmarkedIds,
  ]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    difficultyFilter !== "All" ||
    statusFilter !== "All" ||
    categoryFilter !== "All";

  const resetFilters = () => {
    setSearchQuery("");
    setDifficultyFilter("All");
    setStatusFilter("All");
    setCategoryFilter("All");
  };

  const handleToggleBookmark = (question: Question) => {
    const isBookmarked = toggleBookmarkedProblem(question.id);
    setBookmarkedIds(new Set(getBookmarkedProblemIds()));
    toast(isBookmarked ? "Problem bookmarked" : "Bookmark removed", {
      description: question.title,
    });
  };

  const handlePickRandom = () => {
    if (questions.length === 0) return;
    const unsolved = questions.filter((question) => !solvedQuestionIds.has(question.id));
    const pool = unsolved.length > 0 ? unsolved : questions;
    const randomQuestion = pool[Math.floor(Math.random() * pool.length)];
    if (randomQuestion) navigate(`/problem/${randomQuestion.id}`);
  };

  const firstName = user?.username ?? "";
  const solvedCount = stats?.solvedCount ?? 0;
  const greeting = getGreeting();

  return (
    <div className="min-h-dvh">
      <Navbar />

      <main className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6">
        <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-[34px] font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[40px]">
              {greeting}
              {firstName ? <span className="text-ink-muted">, {firstName}</span> : null}
            </h1>
            <p className="mt-2 text-[17px] text-ink-secondary">
              {loading
                ? "Loading your progress…"
                : solvedCount === 0
                  ? "Pick a problem and write your first solution."
                  : `You've solved ${solvedCount} of ${questions.length} problems. Keep going.`}
            </p>
          </div>

          <Button variant="primary" size="lg" onClick={handlePickRandom} disabled={questions.length === 0}>
            <Shuffle />
            Pick a problem
          </Button>
        </header>

        {error ? (
          <Card className="mb-6 flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
              <div>
                <p className="text-[15px] font-medium text-ink">Couldn't load the problem set</p>
                <p className="mt-0.5 text-sm text-ink-muted">{error}</p>
              </div>
            </div>
            <Button onClick={loadData}>Try again</Button>
          </Card>
        ) : null}

        <StatsOverview stats={stats} loading={loading} />

        <section aria-labelledby="problems-heading" className="mt-10">
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <h2 id="problems-heading" className="text-[22px] font-semibold tracking-[-0.02em]">
              Problems
              <span className="ml-2 text-[15px] font-normal text-ink-muted">
                {loading ? "" : hasActiveFilters ? `${filteredQuestions.length} of ${questions.length}` : questions.length}
              </span>
            </h2>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div
                role="radiogroup"
                aria-label="Filter by difficulty"
                className="flex rounded-full bg-fill p-1"
              >
                {DIFFICULTY_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={difficultyFilter === option}
                    onClick={() => setDifficultyFilter(option)}
                    className={cn(
                      "flex-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all duration-200",
                      difficultyFilter === option
                        ? "bg-white text-ink shadow-[0_1px_3px_rgba(36,57,91,0.14)]"
                        : "text-ink-secondary hover:text-ink",
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <Select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                  aria-label="Filter by status"
                  className="h-9 rounded-full text-[13px]"
                >
                  <option value="All">Any status</option>
                  <option value="Solved">Solved</option>
                  <option value="Unsolved">Unsolved</option>
                  <option value="Bookmarked">Bookmarked</option>
                </Select>

                <Select
                  value={categoryFilter}
                  onChange={(event) => setCategoryFilter(event.target.value)}
                  aria-label="Filter by topic"
                  className="h-9 max-w-[180px] rounded-full text-[13px]"
                >
                  <option value="All">All topics</option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-hairline p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <Input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search problems"
                  aria-label="Search problems"
                  className="h-10 rounded-full border-transparent bg-fill pl-10 pr-16 shadow-none hover:bg-fill-strong focus:bg-white/90"
                />
                <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md bg-white/80 px-1.5 py-0.5 font-sans text-[11px] text-ink-muted shadow-[0_1px_1px_rgba(36,57,91,0.1)] sm:block">
                  {modifier}K
                </kbd>
              </div>
            </div>

            {loading ? (
              <ul aria-label="Loading problems" className="divide-y divide-hairline">
                {Array.from({ length: 6 }).map((_, index) => (
                  <li key={index} className="flex items-center gap-4 px-5 py-4">
                    <Skeleton className="h-5 w-5 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-64" />
                      <Skeleton className="h-3 w-32" />
                    </div>
                    <Skeleton className="h-4 w-14" />
                  </li>
                ))}
              </ul>
            ) : filteredQuestions.length === 0 ? (
              <EmptyState
                icon={Search}
                title={questions.length === 0 ? "No problems yet" : "No matching problems"}
                description={
                  questions.length === 0
                    ? "Seed the database to add problems."
                    : "Try a different search, or clear the filters."
                }
                action={
                  questions.length === 0 ? undefined : (
                    <Button size="sm" onClick={resetFilters}>
                      Clear filters
                    </Button>
                  )
                }
              />
            ) : (
              <ul className="divide-y divide-hairline">
                {filteredQuestions.map((question) => {
                  const isSolved = solvedQuestionIds.has(question.id);
                  const isAttempted = !isSolved && attemptedQuestionIds.has(question.id);
                  const isBookmarked = bookmarkedIds.has(question.id);
                  const difficulty = getDifficultyMeta(question.difficulty);
                  const number = questionNumbers.get(question.id) ?? 0;

                  return (
                    <li key={question.id} className="group relative">
                      <Link
                        to={`/problem/${question.id}`}
                        className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-white/50 focus-visible:bg-white/60 focus-visible:outline-none"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                          {isSolved ? (
                            <CheckCircle2 className="h-5 w-5 fill-success text-white" aria-label="Solved" />
                          ) : isAttempted ? (
                            <CircleDashed className="h-5 w-5 text-warning/70" aria-label="Attempted" />
                          ) : (
                            <Circle className="h-5 w-5 text-ink-muted/35" aria-label="Not started" />
                          )}
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium text-ink">
                            <span className="mr-2 tabular-nums text-ink-muted">{number}.</span>
                            {question.title}
                          </span>
                          <span className="mt-0.5 block truncate text-[13px] text-ink-muted">
                            <span className={cn("font-medium sm:hidden", difficulty.textClass)}>
                              {difficulty.label} ·{" "}
                            </span>
                            {question.category ?? "General"}
                          </span>
                        </span>

                        <span className={cn("hidden w-16 shrink-0 text-right text-[13px] font-medium sm:block", difficulty.textClass)}>
                          {difficulty.label}
                        </span>

                        <span className="hidden w-9 shrink-0 sm:block" aria-hidden="true" />
                        <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted/60 transition-transform group-hover:translate-x-0.5" />
                      </Link>

                      <button
                        type="button"
                        onClick={() => handleToggleBookmark(question)}
                        aria-label={isBookmarked ? `Remove bookmark from ${question.title}` : `Bookmark ${question.title}`}
                        aria-pressed={isBookmarked}
                        className={cn(
                          "absolute right-12 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full transition-all hover:bg-fill focus-visible:opacity-100 sm:flex",
                          isBookmarked ? "text-[#D4A64A]" : "text-ink-muted opacity-0 group-hover:opacity-100",
                        )}
                      >
                        <Star className={cn("h-4 w-4", isBookmarked && "fill-current")} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </section>

        <section aria-label="Activity" className="mt-10">
          <ActivityHeatmap
            activity={stats?.activity ?? {}}
            totalSubmissions={stats?.totalSubmissions ?? 0}
            activeDays={stats?.activeDays ?? 0}
          />
        </section>
      </main>
    </div>
  );
}

function getGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
