import { useEffect, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronUp, Copy, Plus, RotateCcw, X } from "lucide-react";

import type { RunResultResponse, SubmissionCaseResult, SubmissionStatus, TestCase } from "@/lib/types";
import { formatMemory, formatRuntime, getStatusMeta, toneTextClass } from "@/lib/ui";
import { cn } from "@/lib/utils";

export interface SubmissionResultView {
  status: SubmissionStatus;
  output?: string | null;
  error?: string | null;
  passedCount?: number;
  totalCount?: number;
  timeMs?: number | null;
  memoryKb?: number | null;
  cases?: SubmissionCaseResult[];
}

export interface LiveEvaluationProgress {
  phase: "compiling" | "testcase" | "completed";
  current?: number;
  total?: number;
  passed?: boolean;
}

interface ConsolePanelProps {
  testCases?: TestCase[];
  /** Which action's result the Result tab shows */
  latestAction?: "run" | "submit" | null;
  isRunning?: boolean;
  runResult?: RunResultResponse | null;
  isSubmitting?: boolean;
  liveProgress?: LiveEvaluationProgress | null;
  submissionResult?: SubmissionResultView | null;
  pollTimedOut?: boolean;
  customInputs?: string[];
  onCustomInputsChange?: (inputs: string[]) => void;
  isOpen: boolean;
  onToggleOpen: () => void;
  shortcutHint?: string;
}

const MAX_CUSTOM_CASES = 10;

const BLOCK = "max-h-44 overflow-auto whitespace-pre-wrap rounded-xl bg-white/65 p-3 font-mono text-[13px] leading-5 text-ink ring-1 ring-hairline";

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  };
  return { copied, copy };
}

function Block({
  label,
  value,
  tone = "default",
  copyId,
  copy,
}: {
  label: ReactNode;
  value: string;
  tone?: "default" | "danger";
  copyId: string;
  copy: ReturnType<typeof useCopy>;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-center justify-between text-xs text-ink-muted">
        <span className="font-medium">{label}</span>
        <button
          type="button"
          onClick={() => copy.copy(value, copyId)}
          className="flex items-center gap-1 rounded-full px-2 py-0.5 transition-colors hover:bg-fill hover:text-ink"
          aria-label="Copy"
        >
          {copy.copied === copyId ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
        </button>
      </div>
      <pre className={cn(BLOCK, tone === "danger" && "bg-danger/[0.06] text-danger ring-danger/20")}>
        {value || <span className="text-ink-muted">(empty)</span>}
      </pre>
    </div>
  );
}

function Verdict({
  status,
  subtitle,
  timeMs,
  memoryKb,
}: {
  status: SubmissionStatus | string;
  subtitle?: string;
  timeMs?: number | null;
  memoryKb?: number | null;
}) {
  const meta = getStatusMeta(status);
  const runtime = formatRuntime(timeMs);
  const memory = formatMemory(memoryKb);

  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className={cn("text-[22px] font-semibold tracking-[-0.02em]", toneTextClass(meta.tone))}>{meta.label}</p>
        {subtitle ? <p className="mt-0.5 text-[13px] text-ink-muted">{subtitle}</p> : null}
      </div>
      {runtime || memory ? (
        <div className="flex gap-2">
          {runtime ? <Metric label="Runtime" value={runtime} /> : null}
          {memory ? <Metric label="Memory" value={memory} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/65 px-3 py-1.5 ring-1 ring-hairline">
      <p className="text-[11px] text-ink-muted">{label}</p>
      <p className="text-sm font-semibold tabular-nums text-ink">{value}</p>
    </div>
  );
}

function Pending({ label, progress }: { label: string; progress?: number }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-8" role="status">
      <div className="flex items-center gap-2.5 text-sm text-ink-secondary">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-ocean border-t-transparent" />
        {label}
      </div>
      {progress !== undefined ? (
        <div className="h-1.5 w-64 overflow-hidden rounded-full bg-fill-strong">
          <div
            className="h-full rounded-full bg-gradient-to-r from-aqua to-ocean transition-[width] duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

function CasePill({
  active,
  onClick,
  passed,
  children,
}: {
  active: boolean;
  onClick: () => void;
  passed?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium transition-colors",
        active ? "bg-white text-ink shadow-[0_1px_3px_rgba(36,57,91,0.14)]" : "text-ink-secondary hover:bg-fill",
      )}
    >
      {passed !== undefined ? (
        <span className={cn("h-1.5 w-1.5 rounded-full", passed ? "bg-success" : "bg-danger")} />
      ) : null}
      {children}
    </button>
  );
}

export default function ConsolePanel({
  testCases = [],
  latestAction = null,
  isRunning = false,
  runResult = null,
  isSubmitting = false,
  liveProgress = null,
  submissionResult = null,
  pollTimedOut = false,
  customInputs = [],
  onCustomInputsChange,
  isOpen,
  onToggleOpen,
  shortcutHint,
}: ConsolePanelProps) {
  const [activeTab, setActiveTab] = useState<"testcase" | "result">("testcase");
  const [selectedCaseIdx, setSelectedCaseIdx] = useState(0);
  const [selectedRunCaseIdx, setSelectedRunCaseIdx] = useState(0);
  const copy = useCopy();

  useEffect(() => {
    if (isRunning || isSubmitting || runResult || submissionResult) setActiveTab("result");
  }, [isRunning, isSubmitting, runResult, submissionResult]);

  useEffect(() => {
    const firstFail = runResult?.cases?.findIndex((item) => !item.passed) ?? -1;
    setSelectedRunCaseIdx(firstFail >= 0 ? firstFail : 0);
  }, [runResult]);

  const sampleInputs = testCases.map((testCase) => testCase.input);
  const inputs = customInputs.length > 0 ? customInputs : sampleInputs;

  const updateInputs = (next: string[]) => onCustomInputsChange?.(next);
  const handleInputChange = (index: number, value: string) => {
    const next = [...inputs];
    next[index] = value;
    updateInputs(next);
  };
  const handleAddCase = () => {
    if (inputs.length >= MAX_CUSTOM_CASES) return;
    updateInputs([...inputs, ""]);
    setSelectedCaseIdx(inputs.length);
  };
  const handleRemoveCase = (index: number) => {
    if (inputs.length <= 1) return;
    const next = inputs.filter((_, i) => i !== index);
    updateInputs(next);
    setSelectedCaseIdx(Math.min(selectedCaseIdx, next.length - 1));
  };
  const isCustomized = customInputs.length > 0 && customInputs.join("\u0000") !== sampleInputs.join("\u0000");

  const resultTone = (() => {
    const status = latestAction === "submit" ? submissionResult?.status : runResult?.status;
    if (!status) return null;
    return status === "Accepted" ? "bg-success" : "bg-danger";
  })();

  return (
    <div className="glass flex h-full flex-col overflow-hidden rounded-2xl">
      <div className="flex h-12 shrink-0 select-none items-center justify-between px-3">
        <div role="tablist" aria-label="Console" className="flex rounded-full bg-fill p-1">
          {(
            [
              { id: "testcase", label: "Test cases" },
              { id: "result", label: "Result" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                if (!isOpen) onToggleOpen();
              }}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[13px] font-medium transition-all duration-200",
                activeTab === tab.id
                  ? "bg-white text-ink shadow-[0_1px_3px_rgba(36,57,91,0.14)]"
                  : "text-ink-secondary hover:text-ink",
              )}
            >
              {tab.label}
              {tab.id === "result" && resultTone ? <span className={cn("h-1.5 w-1.5 rounded-full", resultTone)} /> : null}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onToggleOpen}
          aria-label={isOpen ? "Collapse console" : "Expand console"}
          aria-expanded={isOpen}
          className="flex h-8 w-8 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-fill hover:text-ink"
        >
          {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
      </div>

      {isOpen ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {activeTab === "testcase" ? (
            <div className="space-y-3">
              <div className="flex items-center gap-1 overflow-x-auto">
                {inputs.map((_, index) => (
                  <CasePill key={index} active={selectedCaseIdx === index} onClick={() => setSelectedCaseIdx(index)}>
                    Case {index + 1}
                  </CasePill>
                ))}
                <button
                  type="button"
                  onClick={handleAddCase}
                  disabled={inputs.length >= MAX_CUSTOM_CASES}
                  aria-label="Add test case"
                  title={inputs.length >= MAX_CUSTOM_CASES ? `Up to ${MAX_CUSTOM_CASES} cases` : "Add test case"}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-fill hover:text-ink disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>

                <div className="ml-auto flex shrink-0 items-center gap-1">
                  {inputs.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => handleRemoveCase(selectedCaseIdx)}
                      className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-ink-muted transition-colors hover:bg-fill hover:text-ink"
                    >
                      <X className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  ) : null}
                  {isCustomized ? (
                    <button
                      type="button"
                      onClick={() => {
                        updateInputs([]);
                        setSelectedCaseIdx(0);
                      }}
                      className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-ink-muted transition-colors hover:bg-fill hover:text-ink"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </button>
                  ) : null}
                </div>
              </div>

              <label htmlFor="custom-testcase-input" className="sr-only">
                Input for case {selectedCaseIdx + 1}
              </label>
              <textarea
                id="custom-testcase-input"
                rows={4}
                value={inputs[selectedCaseIdx] ?? ""}
                onChange={(event) => handleInputChange(selectedCaseIdx, event.target.value)}
                placeholder="Input passed to your program on stdin"
                spellCheck={false}
                className="w-full resize-none rounded-xl bg-white/65 p-3 font-mono text-[13px] leading-5 text-ink ring-1 ring-hairline outline-none transition-shadow placeholder:text-ink-muted/80 focus:bg-white/90 focus:ring-[3px] focus:ring-ocean/25"
              />
              <p className="text-xs text-ink-muted">
                Run checks these inputs against the examples. Custom inputs show your output only.
              </p>
            </div>
          ) : latestAction === null ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              Run your code{shortcutHint ? ` (${shortcutHint})` : ""} to see results here.
            </p>
          ) : latestAction === "run" ? (
            isRunning ? (
              <Pending label="Running your code…" />
            ) : runResult ? (
              <RunResultView
                result={runResult}
                selected={selectedRunCaseIdx}
                onSelect={setSelectedRunCaseIdx}
                copy={copy}
              />
            ) : (
              <p className="py-10 text-center text-sm text-ink-muted">The run didn't return a result.</p>
            )
          ) : isSubmitting ? (
            <Pending
              label={
                liveProgress?.phase === "compiling"
                  ? "Compiling…"
                  : liveProgress?.phase === "testcase"
                    ? `Running test ${liveProgress.current} of ${liveProgress.total}…`
                    : "Submitting…"
              }
              progress={
                liveProgress?.phase === "testcase" && liveProgress.total
                  ? Math.round(((liveProgress.current ?? 0) / liveProgress.total) * 100)
                  : undefined
              }
            />
          ) : pollTimedOut ? (
            <p className="rounded-xl bg-sand/35 p-4 text-sm text-warning">
              This is taking longer than usual. Your verdict will appear on the Submissions page.
            </p>
          ) : submissionResult ? (
            <SubmitResultView result={submissionResult} copy={copy} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function RunResultView({
  result,
  selected,
  onSelect,
  copy,
}: {
  result: RunResultResponse;
  selected: number;
  onSelect: (index: number) => void;
  copy: ReturnType<typeof useCopy>;
}) {
  const cases = result.cases ?? [];
  const passed = cases.filter((item) => item.passed).length;
  const active = cases[selected] ?? cases[0];

  return (
    <div className="space-y-4">
      <Verdict
        status={result.status}
        subtitle={cases.length > 0 ? `${passed} of ${cases.length} cases passed` : undefined}
        timeMs={cases.length > 0 ? result.executionTimeMs ?? result.durationMs : null}
        memoryKb={result.memoryKb}
      />

      {cases.length > 0 ? (
        <>
          <div className="flex gap-1 overflow-x-auto">
            {cases.map((item, index) => (
              <CasePill key={index} active={selected === index} onClick={() => onSelect(index)} passed={item.passed}>
                Case {index + 1}
              </CasePill>
            ))}
          </div>

          {active ? (
            <div className="space-y-3">
              <Block label="Input" value={active.input} copyId={`in-${selected}`} copy={copy} />
              {active.error ? (
                <Block label="Error" value={active.error} tone="danger" copyId={`err-${selected}`} copy={copy} />
              ) : null}
              {active.expectedOutput ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Block
                    label="Your output"
                    value={active.actualOutput}
                    tone={active.passed ? "default" : "danger"}
                    copyId={`out-${selected}`}
                    copy={copy}
                  />
                  <Block label="Expected" value={active.expectedOutput} copyId={`exp-${selected}`} copy={copy} />
                </div>
              ) : (
                <Block label="Output" value={active.actualOutput} copyId={`out-${selected}`} copy={copy} />
              )}
            </div>
          ) : null}
        </>
      ) : (
        <div className="space-y-3">
          {result.error ? <Block label="Error" value={result.error} tone="danger" copyId="run-err" copy={copy} /> : null}
          {result.output ? <Block label="Output" value={result.output} copyId="run-out" copy={copy} /> : null}
        </div>
      )}
    </div>
  );
}

function SubmitResultView({ result, copy }: { result: SubmissionResultView; copy: ReturnType<typeof useCopy> }) {
  const passed = result.passedCount ?? 0;
  const total = result.totalCount ?? 0;
  const cases = result.cases ?? [];
  const accepted = result.status === "Accepted";
  const firstFailing = cases.findIndex((item) => !item.passed);

  return (
    <div className="space-y-4">
      <Verdict
        status={result.status}
        subtitle={total > 0 ? `${passed} of ${total} test cases passed` : undefined}
        timeMs={accepted ? result.timeMs : null}
        memoryKb={accepted ? result.memoryKb : null}
      />

      {total > 0 ? (
        <div className="flex flex-wrap gap-1.5" aria-label={`${passed} of ${total} test cases passed`}>
          {Array.from({ length: total }).map((_, index) => {
            const item = cases[index];
            return (
              <span
                key={index}
                title={`Test ${index + 1}: ${!item ? "Not run" : item.passed ? "Passed" : item.timedOut ? "Timed out" : "Failed"}`}
                className={cn(
                  "h-2.5 w-2.5 rounded-full",
                  !item ? "bg-fill-strong" : item.passed ? "bg-success" : item.timedOut ? "bg-[#D4A64A]" : "bg-danger",
                )}
              />
            );
          })}
        </div>
      ) : null}

      {!accepted && (result.error || result.output) ? (
        <Block
          label={
            result.status === "CompileError"
              ? "Compiler output"
              : firstFailing >= 0
                ? `Output on test ${firstFailing + 1}`
                : "Output"
          }
          value={result.error || result.output || ""}
          tone="danger"
          copyId="sub-out"
          copy={copy}
        />
      ) : null}

      {!accepted && firstFailing >= 0 ? (
        <p className="text-xs text-ink-muted">
          Hidden test details aren't shown. Try edge cases like empty input, duplicates, or large values.
        </p>
      ) : null}
    </div>
  );
}
