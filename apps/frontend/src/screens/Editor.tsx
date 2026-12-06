import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Copy,
  History,
  Lightbulb,
  Play,
  Star,
} from "lucide-react";
import { toast } from "sonner";

import CodeEditor from "@/components/ui/CodeEditor";
import ConsolePanel, {
  type LiveEvaluationProgress,
  type SubmissionResultView,
} from "@/components/ui/ConsolePanel";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Markdown } from "@/components/ui/markdown";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { Question, Submission, RunResultResponse } from "@/lib/types";
import { getStarterCode } from "@/lib/codeTemplates";
import {
  ApiError,
  fetchAllQuestions,
  fetchQuestionById,
  fetchUserSubmissions,
  getBookmarkedProblemIds,
  pollForSubmissionResult,
  runCodeAPI,
  submitCodeAPI,
  subscribeToSubmissionStream,
  toggleBookmarkedProblem,
} from "@/lib/api";
import {
  clearDraft,
  consumeForkPayload,
  getDraft,
  getPreferredLanguage,
  saveDraft,
  setPreferredLanguage,
} from "@/lib/drafts";
import {
  formatDateTime,
  formatRelativeTime,
  formatRuntime,
  getDifficultyMeta,
  getLanguageLabel,
  getModifierKey,
  getStatusMeta,
  toneTextClass,
} from "@/lib/ui";
import { usePageTitle } from "@/lib/usePageTitle";
import { cn } from "@/lib/utils";

const LANGUAGES = [
  { value: "python", label: "Python 3" },
  { value: "cpp", label: "C++ 17" },
  { value: "javascript", label: "JavaScript" },
];

type LeftTab = "description" | "hints" | "submissions" | "editorial";

export default function Editor() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const modifier = getModifierKey();

  const [allQuestions, setAllQuestions] = useState<Question[]>([]);
  const [question, setQuestion] = useState<Question | null>(null);
  const [pastSubmissions, setPastSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isBookmarked, setIsBookmarked] = useState(false);

  const [language, setLanguage] = useState(getPreferredLanguage);
  const [code, setCode] = useState("");
  const [draftStatus, setDraftStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [activeLeftTab, setActiveLeftTab] = useState<LeftTab>("description");
  const [revealedHints, setRevealedHints] = useState(0);
  const [copiedExampleIndex, setCopiedExampleIndex] = useState<number | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const [runResult, setRunResult] = useState<RunResultResponse | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [customInputs, setCustomInputs] = useState<string[]>([]);
  const [isConsoleOpen, setIsConsoleOpen] = useState(true);
  const [latestAction, setLatestAction] = useState<"run" | "submit" | null>(null);
  /** Which pane is visible on narrow screens, where the panes stack */
  const [mobilePane, setMobilePane] = useState<"problem" | "code">("problem");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [liveProgress, setLiveProgress] = useState<LiveEvaluationProgress | null>(null);
  const [submissionResult, setSubmissionResult] = useState<SubmissionResultView | null>(null);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [leftPanePercent, setLeftPanePercent] = useState(45);
  const [consoleHeight, setConsoleHeight] = useState(340);
  const [isDraggingH, setIsDraggingH] = useState(false);
  const [isDraggingV, setIsDraggingV] = useState(false);

  const workspaceRef = useRef<HTMLDivElement>(null);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const draftTimerRef = useRef<number | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const runActionRef = useRef<() => void>(() => {});
  const submitActionRef = useRef<() => void>(() => {});
  const draftSnapshotRef = useRef({ questionId: "", language: "python", code: "" });

  draftSnapshotRef.current = {
    questionId: question?.id ?? "",
    language,
    code,
  };

  usePageTitle(question?.title ?? "Problem");

  const refreshSubmissions = useCallback(async () => {
    if (!id) return;
    try {
      const { submissions } = await fetchUserSubmissions({ questionId: id, limit: 50 });
      setPastSubmissions(submissions);
    } catch {
      // Keep the existing list if the refresh fails.
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;

    async function loadProblem() {
      if (!id) return;

      const previousDraft = draftSnapshotRef.current;
      if (previousDraft.questionId && previousDraft.questionId !== id) {
        saveDraft(previousDraft.questionId, previousDraft.language, previousDraft.code);
      }

      setLoading(true);
      setLoadError(null);
      setRunResult(null);
      setSubmissionResult(null);
      setSubmitError(null);
      setRunError(null);
      setLiveProgress(null);
      setPollTimedOut(false);
      setCustomInputs([]);
      setRevealedHints(0);
      setActiveLeftTab("description");
      setLatestAction(null);
      setIsConsoleOpen(true);

      try {
        const [questionData, questionList, submissionList] = await Promise.all([
          fetchQuestionById(id),
          fetchAllQuestions().catch(() => []),
          fetchUserSubmissions({ questionId: id, limit: 50 }).catch(() => ({
            submissions: [] as Submission[],
            pagination: { page: 1, limit: 50, total: 0, totalPages: 1 },
          })),
        ]);

        if (cancelled) return;

        setQuestion(questionData);
        setAllQuestions(questionList);
        setPastSubmissions(submissionList.submissions);
        setIsBookmarked(getBookmarkedProblemIds().includes(id));

        if (questionData) {
          const preferred = getPreferredLanguage();
          const nextLanguage = LANGUAGES.some((item) => item.value === preferred)
            ? preferred
            : "python";
          const fork = consumeForkPayload(id);

          if (fork && LANGUAGES.some((item) => item.value === fork.language)) {
            setLanguage(fork.language);
            setPreferredLanguage(fork.language);
            setCode(fork.code);
            saveDraft(id, fork.language, fork.code);
            setDraftStatus("saved");
            toast("Submission loaded into the editor");
          } else {
            const draft = getDraft(id, nextLanguage);
            setLanguage(nextLanguage);
            setCode(draft ?? getStarterCode(questionData, nextLanguage));
            setDraftStatus(draft ? "saved" : "idle");
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load the problem.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadProblem();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    return () => {
      unsubscribeRef.current?.();
      if (draftTimerRef.current) {
        window.clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }

      const snapshot = draftSnapshotRef.current;
      if (snapshot.questionId) {
        saveDraft(snapshot.questionId, snapshot.language, snapshot.code);
      }
    };
  }, []);

  const persistDraft = useCallback(
    (value: string, lang: string) => {
      if (!question) return;
      if (draftTimerRef.current) {
        window.clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      saveDraft(question.id, lang, value);
      setDraftStatus("saved");
    },
    [question],
  );

  const handleCodeChange = (value: string) => {
    setCode(value);
    if (!question) return;

    setDraftStatus("saving");
    if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    draftTimerRef.current = window.setTimeout(() => {
      draftTimerRef.current = null;
      saveDraft(question.id, language, value);
      setDraftStatus("saved");
    }, 600);
  };

  const clearEvaluationState = () => {
    setLatestAction(null);
    setRunResult(null);
    setRunError(null);
    setSubmissionResult(null);
    setSubmitError(null);
    setLiveProgress(null);
    setPollTimedOut(false);
  };

  const handleLanguageChange = (nextLanguage: string) => {
    if (!question || nextLanguage === language) return;

    persistDraft(code, language);
    setPreferredLanguage(nextLanguage);
    setLanguage(nextLanguage);

    const draft = getDraft(question.id, nextLanguage);
    setCode(draft ?? getStarterCode(question, nextLanguage));
    setDraftStatus(draft ? "saved" : "idle");
    clearEvaluationState();
  };

  const handleResetCode = () => {
    if (!question) return;
    const template = getStarterCode(question, language);

    if (code.trim() !== template.trim()) {
      const confirmed = window.confirm(
        "Reset to the starter code? Your current draft for this language will be replaced.",
      );
      if (!confirmed) return;
    }

    if (draftTimerRef.current) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    clearDraft(question.id, language);
    setCode(template);
    setDraftStatus("idle");
    clearEvaluationState();
    toast("Starter code restored");
  };

  const handleToggleBookmark = () => {
    if (!question) return;
    const next = toggleBookmarkedProblem(question.id);
    setIsBookmarked(next);
    toast(next ? "Problem bookmarked" : "Bookmark removed", { description: question.title });
  };

  const handleRunCode = async () => {
    if (!question || isRunning || isSubmitting) return;
    persistDraft(code, language);
    setIsRunning(true);
    setLatestAction("run");
    setMobilePane("code");
    setRunResult(null);
    setRunError(null);
    setIsConsoleOpen(true);

    try {
      const result = await runCodeAPI({
        questionId: question.id,
        code,
        language,
        customTestCases: customInputs.length > 0 ? customInputs : undefined,
      });
      setRunResult(result);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        navigate("/auth");
        return;
      }
      setRunError(err instanceof Error ? err.message : "Run failed.");
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmitCode = async () => {
    if (!question || isSubmitting || isRunning) return;

    persistDraft(code, language);
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;

    setIsSubmitting(true);
    setLatestAction("submit");
    setMobilePane("code");
    setLiveProgress(null);
    setSubmissionResult(null);
    setSubmitError(null);
    setPollTimedOut(false);
    setIsConsoleOpen(true);

    try {
      const submissionId = await submitCodeAPI({ questionId: question.id, code, language });

      unsubscribeRef.current = subscribeToSubmissionStream(
        submissionId,
        (event) => {
          if (event.type === "compiling") {
            setLiveProgress({ phase: "compiling" });
            return;
          }

          if (event.type === "testcase") {
            setLiveProgress({
              phase: "testcase",
              current: event.current,
              total: event.total,
              passed: event.passed,
            });
            return;
          }

          unsubscribeRef.current?.();
          unsubscribeRef.current = null;
          setLiveProgress(null);
          setIsSubmitting(false);
          setSubmissionResult({
            status: event.status,
            output: event.output,
            passedCount: event.passedCount ?? 0,
            totalCount: event.totalCount ?? 0,
            timeMs: event.timeMs ?? null,
            memoryKb: event.memoryKb ?? null,
            error: event.error,
            cases: event.cases,
          });
          refreshSubmissions();

          const meta = getStatusMeta(event.status);
          if (meta.tone === "success") {
            toast.success("Accepted", {
              description: `${event.passedCount ?? 0} / ${event.totalCount ?? 0} test cases passed`,
            });
          }
        },
        async () => {
          try {
            const result = await pollForSubmissionResult(submissionId);
            if (result) {
              setSubmissionResult({
                status: result.status,
                output: result.output,
                passedCount: result.passedCount,
                totalCount: result.totalCount,
                timeMs: result.timeMs ?? null,
                memoryKb: result.memoryKb ?? null,
                cases: result.results.map((item) => ({
                  passed: item.passed,
                  timedOut: item.timedOut,
                })),
              });
              refreshSubmissions();
            } else {
              setPollTimedOut(true);
            }
          } catch (err) {
            setSubmitError(
              err instanceof Error ? err.message : "Could not load the final submission result.",
            );
          } finally {
            setIsSubmitting(false);
            setLiveProgress(null);
          }
        },
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        navigate("/auth");
        return;
      }
      setSubmitError(err instanceof Error ? err.message : "Submission failed.");
      setIsSubmitting(false);
      setLiveProgress(null);
    }
  };

  runActionRef.current = handleRunCode;
  submitActionRef.current = handleSubmitCode;

  const shortcutGuardRef = useRef({ run: 0, submit: 0 });

  const runFromShortcut = () => {
    const now = performance.now();
    if (now - shortcutGuardRef.current.run < 120) return;
    shortcutGuardRef.current.run = now;
    runActionRef.current();
  };

  const submitFromShortcut = () => {
    const now = performance.now();
    if (now - shortcutGuardRef.current.submit < 120) return;
    shortcutGuardRef.current.submit = now;
    submitActionRef.current();
  };

  const shortcutActionsRef = useRef({ run: runFromShortcut, submit: submitFromShortcut });
  shortcutActionsRef.current = { run: runFromShortcut, submit: submitFromShortcut };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;

      if (event.key === "Enter") {
        event.preventDefault();
        shortcutActionsRef.current.submit();
      } else if (event.key === "'") {
        event.preventDefault();
        shortcutActionsRef.current.run();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (isDraggingH && workspaceRef.current) {
        const rect = workspaceRef.current.getBoundingClientRect();
        const nextPercent = ((event.clientX - rect.left) / rect.width) * 100;
        if (nextPercent >= 28 && nextPercent <= 72) {
          setLeftPanePercent(nextPercent);
        }
      } else if (isDraggingV && rightPaneRef.current) {
        const rect = rightPaneRef.current.getBoundingClientRect();
        const nextHeight = rect.bottom - event.clientY;
        if (nextHeight >= 160 && nextHeight <= 640) {
          setConsoleHeight(nextHeight);
        }
      }
    };

    const handleMouseUp = () => {
      setIsDraggingH(false);
      setIsDraggingV(false);
    };

    if (isDraggingH || isDraggingV) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    }

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDraggingH, isDraggingV]);

  const currentIndex = allQuestions.findIndex((item) => item.id === id);
  const prevQuestion = currentIndex > 0 ? allQuestions[currentIndex - 1] : null;
  const nextQuestion =
    currentIndex >= 0 && currentIndex < allQuestions.length - 1
      ? allQuestions[currentIndex + 1]
      : null;

  const isSolved = pastSubmissions.some(
    (submission) => submission.status === "Accepted",
  );
  const hasAttempted = pastSubmissions.length > 0;
  const difficulty = getDifficultyMeta(question?.difficulty);
  const hints = question?.hints ?? [];
  const editorial = question?.editorial ?? null;
  const showEditorial = editorial !== null;
  const sampleCases = question?.testCases?.filter((testCase) => testCase.isSample) ?? [];

  if (loading) {
    return (
      <div className="flex h-dvh flex-col gap-3 p-3">
        <div className="glass flex h-14 items-center rounded-2xl px-4">
          <Skeleton className="h-5 w-64" />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-[45%_1fr]">
          <div className="glass space-y-4 rounded-2xl p-6">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-4/6" />
          </div>
          <div className="glass-strong hidden rounded-2xl md:block" />
        </div>
      </div>
    );
  }

  if (loadError || !question) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <Card className="w-full max-w-md">
          <EmptyState
            icon={AlertCircle}
            title={loadError ? "Couldn't load this problem" : "Problem not found"}
            description={loadError ?? "This problem doesn't exist or is no longer available."}
            action={
              <Button asChild>
                <Link to="/">
                  <ArrowLeft />
                  Back to problems
                </Link>
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const tabs: { id: LeftTab; label: string; count?: number }[] = [
    { id: "description", label: "Description" },
    { id: "hints", label: "Hints" },
    ...(showEditorial ? [{ id: "editorial" as const, label: "Approach" }] : []),
    { id: "submissions", label: "Submissions", count: pastSubmissions.length || undefined },
  ];

  return (
    <div className={cn("flex h-dvh flex-col gap-3 p-3", (isDraggingH || isDraggingV) && "select-none")}>
      <header className="glass flex h-14 shrink-0 items-center justify-between gap-3 rounded-2xl pl-2 pr-2.5">
        <div className="flex min-w-0 items-center gap-1">
          <Button variant="ghost" size="sm" asChild className="px-2.5">
            <Link to="/">
              <ChevronLeft />
              <span className="hidden sm:inline">Problems</span>
            </Link>
          </Button>

          <div className="mx-1 hidden h-5 w-px bg-hairline sm:block" />

          <div className="hidden items-center sm:flex">
            {[
              { target: prevQuestion, label: "Previous", Icon: ChevronUp },
              { target: nextQuestion, label: "Next", Icon: ChevronDown },
            ].map(({ target, label, Icon }) =>
              target ? (
                <Link
                  key={label}
                  to={`/problem/${target.id}`}
                  title={`${label}: ${target.title}`}
                  aria-label={`${label} problem: ${target.title}`}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-fill hover:text-ink"
                >
                  <Icon className="h-4 w-4" />
                </Link>
              ) : (
                <span key={label} className="flex h-8 w-8 items-center justify-center text-ink-muted/30">
                  <Icon className="h-4 w-4" />
                </span>
              ),
            )}
          </div>

          <h1 className="ml-1 hidden truncate text-[15px] font-semibold tracking-[-0.01em] text-ink sm:block">
            {question.title}
          </h1>
          {isSolved ? (
            <CheckCircle2 className="ml-1 h-4 w-4 shrink-0 fill-success text-white" aria-label="Solved" />
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden text-xs text-ink-muted lg:inline" aria-live="polite">
            {draftStatus === "saving" ? "Saving…" : draftStatus === "saved" ? "Saved" : ""}
          </span>

          <Select
            value={language}
            onChange={(event) => handleLanguageChange(event.target.value)}
            disabled={isSubmitting || isRunning}
            aria-label="Language"
            className="h-9 w-[112px] rounded-full text-[13px] sm:w-[132px]"
          >
            {LANGUAGES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>

          <Button
            onClick={handleRunCode}
            disabled={isRunning || isSubmitting}
            title={`Run sample tests (${modifier}')`}
          >
            {isRunning ? <Spinner /> : <Play className="fill-current" />}
            <span className="hidden sm:inline">Run</span>
          </Button>

          <Button
            variant="primary"
            onClick={handleSubmitCode}
            disabled={isSubmitting || isRunning}
            title={`Submit (${modifier}↵)`}
          >
            {isSubmitting ? <Spinner light /> : <ArrowUp />}
            <span className="hidden sm:inline">Submit</span>
          </Button>
        </div>
      </header>

      {runError || submitError ? (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-2 rounded-xl bg-danger/10 px-4 py-2 text-[13px] text-danger"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{runError || submitError}</span>
        </div>
      ) : null}

      <div role="tablist" aria-label="Workspace" className="flex shrink-0 rounded-full bg-fill p-1 md:hidden">
        {(["problem", "code"] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            role="tab"
            aria-selected={mobilePane === pane}
            onClick={() => setMobilePane(pane)}
            className={cn(
              "flex-1 rounded-full py-1.5 text-[13px] font-medium transition-all",
              mobilePane === pane ? "bg-white text-ink shadow-[0_1px_3px_rgba(36,57,91,0.14)]" : "text-ink-secondary",
            )}
          >
            {pane === "problem" ? "Problem" : "Code"}
          </button>
        ))}
      </div>

      <div ref={workspaceRef} className="relative flex min-h-0 flex-1">
        <section
          style={{ "--left-pane": `${leftPanePercent}%` } as CSSProperties}
          className={cn(
            "glass w-full flex-col overflow-hidden rounded-2xl md:flex md:w-[var(--left-pane)] md:min-w-[320px] md:shrink-0",
            mobilePane === "problem" ? "flex" : "hidden",
          )}
          aria-label="Problem details"
        >
          <div className="shrink-0 px-4 pb-2 pt-4">
            <div role="tablist" aria-label="Problem panels" className="flex rounded-full bg-fill p-1">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeLeftTab === tab.id}
                  onClick={() => setActiveLeftTab(tab.id)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-1.5 text-[12px] font-medium transition-all duration-200 sm:gap-1.5 sm:px-3 sm:text-[13px]",
                    activeLeftTab === tab.id
                      ? "bg-white text-ink shadow-[0_1px_3px_rgba(36,57,91,0.14)]"
                      : "text-ink-secondary hover:text-ink",
                  )}
                >
                  {tab.label}
                  {tab.count ? <span className="text-[11px] text-ink-muted">{tab.count}</span> : null}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 select-text overflow-y-auto px-6 pb-8 pt-4">
            {activeLeftTab === "description" ? (
              <article className="space-y-6">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] text-ink">
                      {question.title}
                    </h2>
                    <button
                      type="button"
                      onClick={handleToggleBookmark}
                      aria-label={isBookmarked ? "Remove bookmark" : "Bookmark problem"}
                      aria-pressed={isBookmarked}
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-fill",
                        isBookmarked ? "text-[#D4A64A]" : "text-ink-muted hover:text-ink",
                      )}
                    >
                      <Star className={cn("h-[18px] w-[18px]", isBookmarked && "fill-current")} />
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                    <span className={cn("font-medium", difficulty.textClass)}>{difficulty.label}</span>
                    <span className="text-ink-muted">{question.category ?? "General"}</span>
                    {isSolved ? (
                      <span className="flex items-center gap-1 font-medium text-success">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Solved
                      </span>
                    ) : hasAttempted ? (
                      <span className="text-warning">Attempted</span>
                    ) : null}
                  </div>
                </div>

                <Markdown content={question.description} />

                {sampleCases.length > 0 ? (
                  <section className="space-y-3">
                    <h3 className="text-[15px] font-semibold text-ink">Examples</h3>
                    {sampleCases.map((testCase, index) => (
                      <div key={testCase.id || index} className="rounded-xl bg-white/60 p-4 ring-1 ring-hairline">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-[13px] font-medium text-ink-secondary">Example {index + 1}</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(testCase.input);
                              setCopiedExampleIndex(index);
                              setTimeout(() => setCopiedExampleIndex(null), 1500);
                            }}
                            className="flex items-center gap-1 rounded-full px-2 py-0.5 text-xs text-ink-muted transition-colors hover:bg-fill hover:text-ink"
                          >
                            {copiedExampleIndex === index ? (
                              <>
                                <Check className="h-3 w-3 text-success" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy input
                              </>
                            )}
                          </button>
                        </div>
                        <dl className="grid grid-cols-[64px_1fr] gap-y-1 font-mono text-[13px]">
                          <dt className="text-ink-muted">Input</dt>
                          <dd className="whitespace-pre-wrap text-ink">{testCase.input || "(empty)"}</dd>
                          <dt className="text-ink-muted">Output</dt>
                          <dd className="whitespace-pre-wrap font-medium text-ink">{testCase.expectedOutput}</dd>
                        </dl>
                      </div>
                    ))}
                  </section>
                ) : null}

                {question.timeLimitMs || question.memoryLimitMb ? (
                  <p className="text-xs text-ink-muted">
                    Limits: {question.timeLimitMs ? `${question.timeLimitMs / 1000}s per test (C++)` : null}
                    {question.timeLimitMs && question.memoryLimitMb ? " · " : null}
                    {question.memoryLimitMb ? `${question.memoryLimitMb} MB memory` : null}
                  </p>
                ) : null}
              </article>
            ) : null}

            {activeLeftTab === "hints" ? (
              <div className="space-y-3">
                <p className="text-sm text-ink-secondary">
                  Stuck? Reveal one hint at a time — try the problem again after each one.
                </p>

                {hints.slice(0, revealedHints).map((hint, index) => (
                  <div key={index} className="rounded-xl bg-sand/30 p-4 ring-1 ring-sand/60 animate-in fade-in slide-in-from-bottom-1 duration-300">
                    <p className="text-xs font-semibold text-warning">Hint {index + 1}</p>
                    <p className="mt-1 text-sm leading-6 text-ink">{hint}</p>
                  </div>
                ))}

                {hints.length === 0 ? (
                  <EmptyState icon={Lightbulb} title="No hints yet" description="This problem doesn't have hints." />
                ) : revealedHints < hints.length ? (
                  <Button onClick={() => setRevealedHints((value) => value + 1)}>
                    <Lightbulb />
                    {revealedHints === 0 ? "Show a hint" : `Show hint ${revealedHints + 1} of ${hints.length}`}
                  </Button>
                ) : (
                  <p className="text-xs text-ink-muted">That's every hint.</p>
                )}
              </div>
            ) : null}

            {activeLeftTab === "editorial" && editorial ? (
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-medium text-ocean-ink">Approach</p>
                  <h3 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">{editorial.approach}</h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full bg-white/70 px-3 py-1.5 text-[13px] ring-1 ring-hairline">
                    <span className="text-ink-muted">Time </span>
                    <span className="font-mono font-medium text-ink">{editorial.timeComplexity}</span>
                  </span>
                  <span className="rounded-full bg-white/70 px-3 py-1.5 text-[13px] ring-1 ring-hairline">
                    <span className="text-ink-muted">Space </span>
                    <span className="font-mono font-medium text-ink">{editorial.spaceComplexity}</span>
                  </span>
                </div>
                <p className="whitespace-pre-line text-[15px] leading-7 text-ink-secondary">{editorial.explanation}</p>
              </div>
            ) : null}

            {activeLeftTab === "submissions" ? (
              pastSubmissions.length === 0 ? (
                <EmptyState
                  icon={History}
                  title="No submissions yet"
                  description="Your verdicts and past code for this problem will show up here."
                />
              ) : (
                <ul className="divide-y divide-hairline overflow-hidden rounded-xl bg-white/50 ring-1 ring-hairline">
                  {pastSubmissions.map((submission) => {
                    const meta = getStatusMeta(submission.status);
                    return (
                      <li key={submission.id} className="flex items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className={cn("text-sm font-semibold", toneTextClass(meta.tone))}>{meta.label}</p>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            <span title={formatDateTime(submission.createdAt)}>
                              {formatRelativeTime(submission.createdAt)}
                            </span>
                            {" · "}
                            {getLanguageLabel(submission.language)}
                            {" · "}
                            {submission.passedCount}/{submission.totalCount} passed
                            {submission.timeMs != null ? ` · ${formatRuntime(submission.timeMs)}` : ""}
                          </p>
                        </div>
                        {submission.code ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={isRunning || isSubmitting}
                            onClick={() => {
                              persistDraft(code, language);
                              setLanguage(submission.language);
                              setPreferredLanguage(submission.language);
                              setCode(submission.code);
                              saveDraft(question.id, submission.language, submission.code);
                              setDraftStatus("saved");
                              clearEvaluationState();
                              toast("Loaded into the editor");
                            }}
                          >
                            Open
                          </Button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )
            ) : null}
          </div>
        </section>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panels"
          onMouseDown={(event) => {
            event.preventDefault();
            setIsDraggingH(true);
          }}
          className="group hidden w-3 shrink-0 cursor-col-resize items-center justify-center md:flex"
        >
          <div
            className={cn(
              "h-10 w-1 rounded-full bg-ink/10 transition-colors group-hover:bg-ocean/50",
              isDraggingH && "bg-ocean/60",
            )}
          />
        </div>

        <section
          ref={rightPaneRef}
          className={cn("min-w-0 flex-1 flex-col md:flex", mobilePane === "code" ? "flex" : "hidden")}
          aria-label="Code editor"
        >
          <div className="min-h-0 flex-1">
            <CodeEditor
              code={code}
              onChange={handleCodeChange}
              language={language}
              onRun={runFromShortcut}
              onSubmit={submitFromShortcut}
              onReset={handleResetCode}
              disabled={isSubmitting || isRunning}
            />
          </div>

          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize console"
            onMouseDown={(event) => {
              event.preventDefault();
              if (isConsoleOpen) setIsDraggingV(true);
            }}
            className={cn(
              "group flex h-3 shrink-0 items-center justify-center",
              isConsoleOpen && "cursor-row-resize",
            )}
          >
            {isConsoleOpen ? (
              <div
                className={cn(
                  "h-1 w-10 rounded-full bg-ink/10 transition-colors group-hover:bg-ocean/50",
                  isDraggingV && "bg-ocean/60",
                )}
              />
            ) : null}
          </div>

          <div style={isConsoleOpen ? { height: `${consoleHeight}px` } : undefined} className="shrink-0">
            <ConsolePanel
              testCases={question.testCases ?? []}
              latestAction={latestAction}
              isRunning={isRunning}
              runResult={runResult}
              isSubmitting={isSubmitting}
              liveProgress={liveProgress}
              submissionResult={submissionResult}
              pollTimedOut={pollTimedOut}
              customInputs={customInputs}
              onCustomInputsChange={setCustomInputs}
              isOpen={isConsoleOpen}
              onToggleOpen={() => setIsConsoleOpen((value) => !value)}
              shortcutHint={`${modifier}'`}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

function Spinner({ light = false }: { light?: boolean }) {
  return (
    <span
      className={cn(
        "h-3.5 w-3.5 animate-spin rounded-full border-2 border-t-transparent",
        light ? "border-white/80" : "border-ink/50",
      )}
      aria-hidden="true"
    />
  );
}
