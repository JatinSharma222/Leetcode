import { useEffect, useRef, useState } from "react";
import MonacoEditor, { type OnMount } from "@monaco-editor/react";
import { Check, Code2, Copy, Map, Maximize2, Minimize2, RotateCcw } from "lucide-react";

import { defineEditorTheme, EDITOR_FONT_FAMILY, EDITOR_THEME } from "@/lib/monaco";

interface CodeEditorProps {
  code: string;
  onChange: (newCode: string) => void;
  language: string;
  onRun?: () => void;
  onSubmit?: () => void;
  onReset?: () => void;
  disabled?: boolean;
}

const FILE_NAME_MAP: Record<string, string> = {
  python: "solution.py",
  cpp: "solution.cpp",
  javascript: "solution.js",
};

type EditorInstance = Parameters<OnMount>[0];

/** Matches the `main` entry point of the C++, Python and JavaScript starters. */
const MAIN_DEFINITION = /^\s*(?:int\s+main|def\s+main|function\s+main)\s*\(/;

/**
 * Collapse the starter's I/O `main` so only the function to implement is in view.
 * Deferred a tick so the model holds the latest value before folding regions are computed.
 */
function foldMain(editor: EditorInstance) {
  setTimeout(() => {
    const model = editor.getModel();
    if (!model) return;
    for (let line = 1; line <= model.getLineCount(); line++) {
      if (MAIN_DEFINITION.test(model.getLineContent(line))) {
        editor.trigger("fold-main", "editor.fold", { selectionLines: [line - 1], levels: 1 });
        return;
      }
    }
  }, 0);
}

export default function CodeEditor({
  code,
  onChange,
  language,
  onRun,
  onSubmit,
  onReset,
  disabled = false,
}: CodeEditorProps) {
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [minimapEnabled, setMinimapEnabled] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorInstance | null>(null);
  const onRunRef = useRef(onRun);
  const onSubmitRef = useRef(onSubmit);

  onRunRef.current = onRun;
  onSubmitRef.current = onSubmit;

  const handleEditorMount: OnMount = (editor, monaco) => {
    defineEditorTheme(monaco);
    monaco.editor.setTheme(EDITOR_THEME);
    editorRef.current = editor;
    foldMain(editor);

    editor.onKeyDown((event) => {
      if (!(event.metaKey || event.ctrlKey)) return;

      if (event.keyCode === monaco.KeyCode.Enter) {
        event.preventDefault();
        event.stopPropagation();
        onSubmitRef.current?.();
      } else if (event.keyCode === monaco.KeyCode.Quote) {
        event.preventDefault();
        event.stopPropagation();
        onRunRef.current?.();
      }
    });

    editor.focus();
  };

  // Switching language loads a different starter; collapse its main too.
  useEffect(() => {
    if (editorRef.current) foldMain(editorRef.current);
  }, [language]);

  const handleReset = () => {
    onReset?.();
    if (editorRef.current) foldMain(editorRef.current);
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;

    try {
      if (document.fullscreenElement === containerRef.current) {
        await document.exitFullscreen();
      } else {
        await containerRef.current.requestFullscreen();
      }
    } catch {
      // Fullscreen can be blocked by the browser; leave the editor as-is.
    }
  };

  const fileName = FILE_NAME_MAP[language] || "solution.txt";

  return (
    <div
      ref={containerRef}
      className={`glass-strong flex h-full flex-col overflow-hidden ${
        isFullscreen ? "fixed inset-0 z-50 rounded-none" : "rounded-2xl"
      }`}
    >
      <div className="flex h-11 shrink-0 select-none items-center justify-between border-b border-hairline pl-4 pr-2">
        <div className="flex h-full items-center gap-2 text-[13px] font-medium text-ink-secondary">
          <Code2 className="h-4 w-4 text-ocean" />
          <span>{fileName}</span>
        </div>

        <div className="flex items-center text-ink-muted">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy code"
              title="Copy code"
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-fill hover:text-ink"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-success" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>

            {onReset ? (
              <button
                type="button"
                onClick={handleReset}
                aria-label="Reset to starter code"
                title="Reset to starter code"
                className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-fill hover:text-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setMinimapEnabled((prev) => !prev)}
              aria-label={minimapEnabled ? "Hide minimap" : "Show minimap"}
              aria-pressed={minimapEnabled}
              title="Toggle minimap"
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-fill hover:text-ink"
            >
              <Map className={`h-3.5 w-3.5 ${minimapEnabled ? "text-ocean-ink" : ""}`} />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-fill hover:text-ink"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <MonacoEditor
          height="100%"
          language={language}
          value={code}
          onChange={(value) => onChange(value || "")}
          onMount={handleEditorMount}
          theme={EDITOR_THEME}
          options={{
            readOnly: disabled,
            minimap: { enabled: minimapEnabled },
            fontSize: 14,
            lineHeight: 22,
            fontFamily: EDITOR_FONT_FAMILY,
            lineNumbers: "on",
            lineNumbersMinChars: 3,
            glyphMargin: false,
            folding: true,
            scrollBeyondLastLine: false,
            renderLineHighlight: "line",
            cursorBlinking: "smooth",
            smoothScrolling: true,
            automaticLayout: true,
            tabSize: 4,
            padding: { top: 16, bottom: 16 },
            overviewRulerBorder: false,
            hideCursorInOverviewRuler: true,
            scrollbar: {
              verticalScrollbarSize: 6,
              horizontalScrollbarSize: 6,
            },
          }}
        />
      </div>
    </div>
  );
}
