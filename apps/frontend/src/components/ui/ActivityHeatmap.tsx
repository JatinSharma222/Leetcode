import { useMemo } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface ActivityHeatmapProps {
  activity: Record<string, number>;
  totalSubmissions?: number;
  activeDays?: number;
}

const COLOR_LEVELS = ["rgba(36, 57, 91, 0.07)", "#CDE8EE", "#7FC8D6", "#4379A2", "#24395B"];

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export default function ActivityHeatmap({
  activity,
  totalSubmissions = 0,
  activeDays = 0,
}: ActivityHeatmapProps) {
  const { grid, months } = useMemo(() => {
    const today = new Date();
    const endDate = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
    );
    endDate.setUTCDate(endDate.getUTCDate() + (6 - endDate.getUTCDay()));

    const startDate = new Date(endDate);
    startDate.setUTCDate(endDate.getUTCDate() - (52 * 7 - 1));

    const weeks: { level: number; date: string; count: number }[][] = [];
    const monthLabels: { label: string; column: number }[] = [];
    let lastMonth = -1;
    const cursor = new Date(startDate);

    for (let week = 0; week < 52; week += 1) {
      const column: { level: number; date: string; count: number }[] = [];

      for (let day = 0; day < 7; day += 1) {
        const key = toDateKey(cursor);
        const count = activity[key] ?? 0;
        let level = 0;
        if (count >= 7) level = 4;
        else if (count >= 4) level = 3;
        else if (count >= 2) level = 2;
        else if (count >= 1) level = 1;

        if (day === 0 && cursor.getUTCMonth() !== lastMonth) {
          const lastColumn = monthLabels[monthLabels.length - 1]?.column ?? -3;
          if (week - lastColumn >= 3) {
            monthLabels.push({
              label: cursor.toLocaleString("en", { month: "short", timeZone: "UTC" }),
              column: week,
            });
          }
          lastMonth = cursor.getUTCMonth();
        }

        column.push({ level, date: key, count });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }

      weeks.push(column);
    }

    return { grid: weeks, months: monthLabels };
  }, [activity]);

  return (
    <Card>
      <CardHeader className="gap-1 pb-4 sm:flex-row sm:items-baseline sm:justify-between">
        <CardTitle>Activity</CardTitle>
        <p className="text-[13px] text-ink-muted">
          {totalSubmissions === 0
            ? "Your submissions will appear here."
            : `${totalSubmissions} ${totalSubmissions === 1 ? "submission" : "submissions"} across ${activeDays} active ${activeDays === 1 ? "day" : "days"}`}
        </p>
      </CardHeader>

      <CardContent>
        <div className="overflow-x-auto pb-1">
          <div className="min-w-[760px]">
            <svg
              viewBox="0 0 832 126"
              className="h-auto w-full text-ink-muted"
              role="img"
              aria-label={`Activity heatmap with ${totalSubmissions} submissions across ${activeDays} active days`}
            >
              {months.map((month) => (
                <text
                  key={`${month.label}-${month.column}`}
                  x={month.column * 16}
                  y={10}
                  fill="currentColor"
                  fontSize="10"
                  fontFamily="var(--font-sans)"
                >
                  {month.label}
                </text>
              ))}

              {grid.map((week, weekIndex) => (
                <g key={weekIndex}>
                  {week.map((cell, dayIndex) => (
                    <rect
                      key={cell.date}
                      x={weekIndex * 16}
                      y={20 + dayIndex * 15}
                      width="11.5"
                      height="11.5"
                      rx="3"
                      fill={COLOR_LEVELS[cell.level]}
                      className="transition-opacity hover:opacity-70"
                    >
                      <title>
                        {cell.count} {cell.count === 1 ? "submission" : "submissions"} on {cell.date}
                      </title>
                    </rect>
                  ))}
                </g>
              ))}
            </svg>
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5 pt-3 text-xs text-ink-muted">
          <span>Less</span>
          {COLOR_LEVELS.map((color) => (
            <span key={color} className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
          ))}
          <span>More</span>
        </div>
      </CardContent>
    </Card>
  );
}
