import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AlertCircle, ArrowRight, Check, Copy, Download, History, Search } from "lucide-react";
import MonacoEditor from "@monaco-editor/react";
import { toast } from "sonner";

import Navbar from "@/components/ui/Navbar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ApiError,
  fetchSubmissionById,
  fetchSubmissionStats,
  fetchUserSubmissions,
} from "@/lib/api";
import { setForkPayload } from "@/lib/drafts";
import { defineEditorTheme, EDITOR_FONT_FAMILY, EDITOR_THEME } from "@/lib/monaco";
import type {
  PaginationMetadata,
  Submission,
  SubmissionDetail,
  UserStats,
} from "@/lib/types";
import {
  formatDateTime,
  formatMemory,
  formatRelativeTime,
  formatRuntime,
  getLanguageLabel,
  getStatusMeta,
  toneTextClass,
} from "@/lib/ui";
import { usePageTitle } from "@/lib/usePageTitle";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

const VERDICT_OPTIONS = [
  { value: "All", label: "All verdicts" },
  { value: "Accepted", label: "Accepted" },
  { value: "WrongAnswer", label: "Wrong Answer" },
  { value: "RuntimeError", label: "Runtime Error" },
  { value: "TLE", label: "Time Limit Exceeded" },
  { value: "MLE", label: "Memory Limit Exceeded" },
  { value: "CompileError", label: "Compile Error" },
];

const LANGUAGE_OPTIONS = [
  { value: "All", label: "All languages" },
  { value: "python", label: "Python 3" },
  { value: "cpp", label: "C++ 17" },
  { value: "javascript", label: "JavaScript" },
];

const LANGUAGE_EXTENSIONS: Record<string, string> = {
  python: "py",
  cpp: "cpp",
  javascript: "js",
};

const EMPTY_PAGINATION: PaginationMetadata = {
  page: 1,
  limit: PAGE_SIZE,
  total: 0,
  totalPages: 1,
};

export default function Submissions() {
  usePageTitle("Submissions");

  const navigate = useNavigate();

  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [pagination, setPagination] = useState<PaginationMetadata>(EMPTY_PAGINATION);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [languageFilter, setLanguageFilter] = useState("All");

  const [selectedSub, setSelectedSub] = useState<Submission | null>(null);
  const [detail, setDetail] = useState<SubmissionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, languageFilter]);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const data = await fetchSubmissionStats();
      setStats(data);
    } catch {
      // The table can still work if aggregate stats fail.
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchUserSubmissions({
        page,
        limit: PAGE_SIZE,
        status: statusFilter,
        language: languageFilter,
        search: debouncedSearch || undefined,
      });

      if (result.pagination.totalPages > 0 && page > result.pagination.totalPages) {
        setPage(result.pagination.totalPages);
        return;
      }

      setSubmissions(result.submissions);
      setPagination(result.pagination);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        navigate("/auth");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load submissions.");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, languageFilter, debouncedSearch, navigate]);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  useEffect(() => {
    if (submissions.length === 0) {
      setSelectedSub(null);
      return;
    }
    if (!selectedSub || !submissions.some((submission) => submission.id === selectedSub.id)) {
      setSelectedSub(submissions[0] ?? null);
    }
  }, [submissions, selectedSub]);

  useEffect(() => {
    if (!selectedSub) {
      setDetail(null);
      return;
    }

    let cancelled = false;
    setDetail(null);
    setDetailLoading(true);
    fetchSubmissionById(selectedSub.id)
      .then((result) => {
        if (!cancelled) setDetail(result);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSub]);

  const hasActiveFilters =
    search.trim().length > 0 || statusFilter !== "All" || languageFilter !== "All";

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("All");
    setLanguageFilter("All");
    setPage(1);
  };

  const copyText = async (text: string, target: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedTarget(target);
    setTimeout(() => setCopiedTarget(null), 1500);
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const rows: Submission[] = [];
      let exportPage = 1;
      let totalPages = 1;

      do {
        const result = await fetchUserSubmissions({
          page: exportPage,
          limit: 100,
          status: statusFilter,
          language: languageFilter,
          search: debouncedSearch || undefined,
        });
        rows.push(...result.submissions);
        totalPages = result.pagination.totalPages;
        exportPage += 1;
      } while (exportPage <= totalPages && exportPage <= 100);

      if (rows.length === 0) {
        toast("No submissions to export");
        return;
      }

      const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
      const header = [
        "id",
        "problem",
        "status",
        "language",
        "passed",
        "total",
        "created_at",
      ].join(",");
      const body = rows
        .map((submission) =>
          [
            escape(submission.id),
            escape(submission.question?.title ?? submission.questionId),
            escape(submission.status),
            escape(submission.language),
            submission.passedCount,
            submission.totalCount,
            escape(submission.createdAt),
          ].join(","),
        )
        .join("\n");

      const blob = new Blob([`${header}\n${body}`], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `ateliercode-submissions-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${rows.length} submissions`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  const openInEditor = (submission: Submission) => {
    setForkPayload({
      questionId: submission.questionId,
      language: submission.language,
      code: submission.code,
    });
    navigate(`/problem/${submission.questionId}`);
  };

  const selected = detail && selectedSub && detail.id === selectedSub.id ? detail : selectedSub;
  const caseResults = detail?.results ?? [];
  const selectedMeta = selected ? getStatusMeta(selected.status) : null;

  const summary = useMemo(() => {
    if (!stats) return null;
    const parts = [
      `${stats.totalSubmissions} ${stats.totalSubmissions === 1 ? "submission" : "submissions"}`,
      `${Math.round(stats.acceptanceRate)}% accepted`,
      `${stats.solvedCount} of ${stats.totalQuestions} problems solved`,
    ];
    const top = Object.entries(stats.languageCounts).sort((a, b) => b[1] - a[1])[0];
    if (top) parts.push(`mostly ${getLanguageLabel(top[0])}`);
    return parts.join(" · ");
  }, [stats]);

  return (
    <div className="min-h-dvh">
      <Navbar />

      <main className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6">
        <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-[34px] font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[40px]">
              Submissions
            </h1>
            <p className="mt-2 min-h-[1.5em] text-[17px] text-ink-secondary">
              {statsLoading ? "Loading your history…" : summary ?? "Every verdict and the code behind it."}
            </p>
          </div>

          <Button onClick={handleExportCSV} disabled={exporting || pagination.total === 0}>
            <Download />
            {exporting ? "Exporting…" : "Export CSV"}
          </Button>
        </header>

        {error ? (
          <Card className="mb-6 flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
              <div>
                <p className="text-[15px] font-medium text-ink">Couldn't load submissions</p>
                <p className="mt-0.5 text-sm text-ink-muted">{error}</p>
              </div>
            </div>
            <Button onClick={loadSubmissions}>Try again</Button>
          </Card>
        ) : null}

        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by problem"
              aria-label="Search submissions"
              className="h-10 rounded-full pl-10"
            />
          </div>
          <div className="flex gap-2">
            <Select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filter by verdict"
              className="h-10 rounded-full sm:w-44"
            >
              {VERDICT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <Select
              value={languageFilter}
              onChange={(event) => setLanguageFilter(event.target.value)}
              aria-label="Filter by language"
              className="h-10 rounded-full sm:w-40"
            >
              {LANGUAGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            {hasActiveFilters ? (
              <Button variant="ghost" onClick={resetFilters} className="h-10">
                Clear
              </Button>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <Card className="overflow-hidden lg:col-span-7">
            {loading ? (
              <ul aria-label="Loading submissions" className="divide-y divide-hairline">
                {Array.from({ length: 6 }).map((_, index) => (
                  <li key={index} className="flex items-center gap-4 px-5 py-4">
                    <Skeleton className="h-2.5 w-2.5 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-48" />
                      <Skeleton className="h-3 w-32" />
                    </div>
                    <Skeleton className="h-4 w-16" />
                  </li>
                ))}
              </ul>
            ) : submissions.length === 0 ? (
              <EmptyState
                icon={History}
                title={hasActiveFilters ? "No matching submissions" : "No submissions yet"}
                description={
                  hasActiveFilters
                    ? "Try a different search, or clear the filters."
                    : "Submit a solution and your verdicts will collect here."
                }
                action={
                  hasActiveFilters ? (
                    <Button size="sm" onClick={resetFilters}>
                      Clear filters
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" asChild>
                      <Link to="/">
                        Browse problems
                        <ArrowRight />
                      </Link>
                    </Button>
                  )
                }
              />
            ) : (
              <ul className="divide-y divide-hairline" aria-label="Submission history">
                {submissions.map((submission) => {
                  const meta = getStatusMeta(submission.status);
                  const isSelected = selectedSub?.id === submission.id;
                  return (
                    <li key={submission.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedSub(submission)}
                        aria-current={isSelected ? "true" : undefined}
                        className={cn(
                          "flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors focus-visible:outline-none",
                          isSelected ? "bg-white/75" : "hover:bg-white/45 focus-visible:bg-white/55",
                        )}
                      >
                        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", toneDotClass(meta.tone))} aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium text-ink">
                            {submission.question?.title ?? submission.questionId}
                          </span>
                          <span className="mt-0.5 block truncate text-[13px] text-ink-muted">
                            <span className={cn("font-medium", toneTextClass(meta.tone))}>{meta.label}</span>
                            {" · "}
                            {getLanguageLabel(submission.language)}
                            {submission.status === "Accepted" && submission.timeMs != null
                              ? ` · ${formatRuntime(submission.timeMs)}`
                              : ""}
                          </span>
                        </span>
                        <span className="hidden shrink-0 text-right sm:block">
                          <span className="block text-[13px] tabular-nums text-ink-secondary">
                            {submission.passedCount}/{submission.totalCount}
                          </span>
                          <span className="block text-xs text-ink-muted" title={formatDateTime(submission.createdAt)}>
                            {formatRelativeTime(submission.createdAt)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {pagination.totalPages > 1 ? (
              <div className="border-t border-hairline px-4 py-3">
                <Pagination page={pagination.page} totalPages={pagination.totalPages} onPageChange={setPage} />
              </div>
            ) : null}
          </Card>

          <div className="lg:sticky lg:top-24 lg:col-span-5">
            <Card>
              {selected && selectedMeta ? (
                <div className="space-y-5 p-6">
                  <div>
                    <p className={cn("text-[22px] font-semibold tracking-[-0.02em]", toneTextClass(selectedMeta.tone))}>
                      {selectedMeta.label}
                    </p>
                    <Link
                      to={`/problem/${selected.questionId}`}
                      className="mt-0.5 inline-block text-[15px] font-medium text-ink hover:text-ocean-ink"
                    >
                      {selected.question?.title ?? selected.questionId}
                    </Link>
                    <p className="mt-0.5 text-[13px] text-ink-muted" title={formatDateTime(selected.createdAt)}>
                      {formatRelativeTime(selected.createdAt)} · {getLanguageLabel(selected.language)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Chip label="Tests" value={`${selected.passedCount}/${selected.totalCount}`} />
                    {selected.status === "Accepted" && formatRuntime(selected.timeMs) ? (
                      <Chip label="Runtime" value={formatRuntime(selected.timeMs)!} />
                    ) : null}
                    {selected.status === "Accepted" && formatMemory(selected.memoryKb) ? (
                      <Chip label="Memory" value={formatMemory(selected.memoryKb)!} />
                    ) : null}
                  </div>

                  {detailLoading ? (
                    <Skeleton className="h-2.5 w-40" />
                  ) : caseResults.length > 0 ? (
                    <div
                      className="flex flex-wrap gap-1.5"
                      aria-label={`${caseResults.filter((result) => result.passed).length} of ${selected.totalCount} tests passed`}
                    >
                      {Array.from({ length: Math.max(selected.totalCount, caseResults.length) }).map((_, index) => {
                        const result = caseResults[index];
                        return (
                          <span
                            key={index}
                            title={`Test ${index + 1}: ${!result ? "Not run" : result.passed ? "Passed" : result.timedOut ? "Timed out" : "Failed"}`}
                            className={cn(
                              "h-2.5 w-2.5 rounded-full",
                              !result
                                ? "bg-fill-strong"
                                : result.passed
                                  ? "bg-success"
                                  : result.timedOut
                                    ? "bg-[#D4A64A]"
                                    : "bg-danger",
                            )}
                          />
                        );
                      })}
                    </div>
                  ) : null}

                  {selected.output && selected.status !== "Accepted" ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-ink-muted">
                        <span className="font-medium">
                          {selected.status === "CompileError" ? "Compiler output" : "Output"}
                        </span>
                        <CopyButton copied={copiedTarget === "output"} onClick={() => copyText(selected.output ?? "", "output")} />
                      </div>
                      <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-xl bg-danger/[0.06] p-3 font-mono text-[13px] leading-5 text-danger ring-1 ring-danger/20">
                        {selected.output}
                      </pre>
                    </div>
                  ) : null}

                  <div className="overflow-hidden rounded-xl bg-white/60 ring-1 ring-hairline">
                    <div className="flex items-center justify-between border-b border-hairline py-1.5 pl-3.5 pr-1.5">
                      <span className="text-[13px] font-medium text-ink-secondary">
                        solution.{LANGUAGE_EXTENSIONS[selected.language] ?? selected.language}
                      </span>
                      <CopyButton copied={copiedTarget === "code"} onClick={() => copyText(selected.code, "code")} />
                    </div>
                    <div className="h-72">
                      <MonacoEditor
                        height="100%"
                        language={selected.language}
                        value={selected.code}
                        beforeMount={defineEditorTheme}
                        theme={EDITOR_THEME}
                        options={{
                          readOnly: true,
                          domReadOnly: true,
                          minimap: { enabled: false },
                          scrollBeyondLastLine: false,
                          fontSize: 13,
                          lineHeight: 20,
                          fontFamily: EDITOR_FONT_FAMILY,
                          lineNumbers: "on",
                          lineNumbersMinChars: 3,
                          renderLineHighlight: "none",
                          folding: false,
                          padding: { top: 10, bottom: 10 },
                          scrollbar: { verticalScrollbarSize: 6, horizontalScrollbarSize: 6 },
                          overviewRulerBorder: false,
                          hideCursorInOverviewRuler: true,
                        }}
                      />
                    </div>
                  </div>

                  <Button variant="primary" className="w-full" onClick={() => openInEditor(selected)}>
                    Open in editor
                    <ArrowRight />
                  </Button>
                </div>
              ) : (
                <EmptyState
                  icon={History}
                  title="Nothing selected"
                  description="Choose a submission to see its verdict and code."
                />
              )}
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/65 px-3 py-1.5 ring-1 ring-hairline">
      <p className="text-[11px] text-ink-muted">{label}</p>
      <p className="text-sm font-semibold tabular-nums text-ink">{value}</p>
    </div>
  );
}

function CopyButton({ copied, onClick }: { copied: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-ink-muted transition-colors hover:bg-fill hover:text-ink"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function toneDotClass(tone: string) {
  switch (tone) {
    case "success":
      return "bg-success";
    case "danger":
      return "bg-danger";
    case "warning":
      return "bg-[#D4A64A]";
    default:
      return "bg-ink-muted/50";
  }
}
