import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { DifficultyLevel, UserStats } from "@/lib/types";
import { DIFFICULTY_META } from "@/lib/ui";

interface StatsOverviewProps {
  stats: UserStats | null;
  loading?: boolean;
  /** Accessible name for the card, e.g. "alice's progress" on a profile. */
  label?: string;
}

function ProgressRing({ value, total }: { value: number; total: number }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const fraction = total > 0 ? Math.min(value / total, 1) : 0;

  return (
    <div className="relative h-[120px] w-[120px] shrink-0">
      <svg viewBox="0 0 108 108" className="h-full w-full -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="progress-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7FC8D6" />
            <stop offset="100%" stopColor="#4379A2" />
          </linearGradient>
        </defs>
        <circle cx="54" cy="54" r={radius} fill="none" stroke="rgba(36,57,91,0.08)" strokeWidth="10" />
        <circle
          cx="54"
          cy="54"
          r={radius}
          fill="none"
          stroke="url(#progress-ring)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[28px] font-semibold leading-none tracking-[-0.03em] text-ink">{value}</span>
        <span className="mt-1 text-xs text-ink-muted">of {total} solved</span>
      </div>
    </div>
  );
}

const DIFFICULTY_BAR: Record<DifficultyLevel, string> = {
  Easy: "bg-success",
  Medium: "bg-[#D4A64A]",
  Hard: "bg-danger",
};

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="mt-0.5 text-[22px] font-semibold tracking-[-0.02em] text-ink">{value}</p>
    </div>
  );
}

export default function StatsOverview({ stats, loading = false, label = "Your progress" }: StatsOverviewProps) {
  if (loading || !stats) {
    return (
      <Card className="flex flex-col gap-8 p-6 sm:flex-row sm:items-center">
        <Skeleton className="h-[120px] w-[120px] rounded-full" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-3 w-full max-w-sm" />
          <Skeleton className="h-3 w-full max-w-sm" />
          <Skeleton className="h-3 w-full max-w-sm" />
        </div>
        <Skeleton className="h-14 w-64" />
      </Card>
    );
  }

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <Card aria-label={label} className="flex flex-col gap-8 p-6 md:flex-row md:items-center">
      <ProgressRing value={stats.solvedCount} total={stats.totalQuestions} />

      <div className="w-full max-w-md flex-1 space-y-3">
        {(Object.keys(DIFFICULTY_META) as DifficultyLevel[]).map((level) => {
          const { solved, total } = stats.difficulty[level] ?? { solved: 0, total: 0 };
          const percent = total > 0 ? (solved / total) * 100 : 0;
          return (
            <div key={level} className="flex items-center gap-3">
              <span className="w-16 text-[13px] font-medium text-ink-secondary">{level}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fill-strong">
                <div
                  className={`h-full rounded-full ${DIFFICULTY_BAR[level]} transition-[width] duration-700 ease-out`}
                  style={{ width: `${percent}%` }}
                />
              </div>
              <span className="w-12 text-right text-[13px] tabular-nums text-ink-muted">
                {solved}/{total}
              </span>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-3 gap-6 md:ml-auto md:gap-10 md:border-l md:border-hairline md:pl-10">
        <Metric label="Acceptance" value={`${Math.round(stats.acceptanceRate)}%`} />
        <Metric label="Streak" value={plural(stats.currentStreak, "day")} />
        <Metric label="This week" value={String(stats.recentSubmissions)} />
      </div>
    </Card>
  );
}
