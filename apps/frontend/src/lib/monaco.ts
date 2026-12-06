import type { Monaco } from "@monaco-editor/react";

export const EDITOR_THEME = "california-light";

/**
 * Monaco cancels in-flight async work (folding, sticky scroll, highlights) on layout changes such
 * as leaving fullscreen, and some of those promises reject with a `Canceled` error nobody awaits.
 * They are expected and harmless, so keep them out of the console and the dev error overlay.
 */
if (typeof window !== "undefined") {
  // Capture phase runs before Bun's dev overlay listener (which ignores preventDefault).
  window.addEventListener(
    "unhandledrejection",
    (event) => {
      const reason = event.reason as { name?: string; message?: string } | undefined;
      if (reason?.name === "Canceled" && reason.message === "Canceled") {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    { capture: true },
  );
}

/** Monospace stack shared by every Monaco instance. */
export const EDITOR_FONT_FAMILY = "'SF Mono', ui-monospace, 'JetBrains Mono', Menlo, Consolas, monospace";

/**
 * Light editor theme in the California Dream palette (Xcode-like syntax colors).
 * The background is transparent so the editor sits on its glass panel.
 */
export function defineEditorTheme(monaco: Monaco) {
  monaco.editor.defineTheme(EDITOR_THEME, {
    base: "vs",
    inherit: true,
    rules: [
      { token: "comment", foreground: "7A8699", fontStyle: "italic" },
      { token: "keyword", foreground: "A0347F", fontStyle: "bold" },
      { token: "string", foreground: "B4472C" },
      { token: "number", foreground: "2F48B0" },
      { token: "type", foreground: "1E6A86" },
      { token: "type.identifier", foreground: "1E6A86" },
      { token: "function", foreground: "24395B" },
      { token: "variable", foreground: "15243C" },
      { token: "identifier", foreground: "15243C" },
      { token: "operator", foreground: "44546E" },
      { token: "delimiter", foreground: "5A667C" },
      { token: "predefined", foreground: "5B3FA8" },
    ],
    colors: {
      "editor.background": "#00000000",
      "editor.foreground": "#15243C",
      "editorGutter.background": "#00000000",
      "editor.lineHighlightBackground": "#4379A20D",
      "editor.lineHighlightBorder": "#00000000",
      "editor.selectionBackground": "#4379A233",
      "editor.inactiveSelectionBackground": "#4379A21F",
      "editorCursor.foreground": "#24395B",
      "editorLineNumber.foreground": "#24395B4D",
      "editorLineNumber.activeForeground": "#24395B",
      "editor.selectionHighlightBackground": "#7FC8D633",
      "editor.wordHighlightBackground": "#7FC8D626",
      "editor.wordHighlightBorder": "#00000000",
      "editor.wordHighlightStrongBackground": "#7FC8D640",
      "editor.wordHighlightStrongBorder": "#00000000",
      "editor.wordHighlightTextBackground": "#7FC8D626",
      "editor.wordHighlightTextBorder": "#00000000",
      "editorBracketMatch.background": "#F6DB9666",
      "editorBracketMatch.border": "#00000000",
      "editorIndentGuide.background1": "#24395B14",
      "editorIndentGuide.activeBackground1": "#24395B33",
      "editorWhitespace.foreground": "#24395B26",
      "scrollbarSlider.background": "#24395B1F",
      "scrollbarSlider.hoverBackground": "#24395B33",
      "scrollbarSlider.activeBackground": "#24395B47",
      "minimap.background": "#FFFFFF00",
      // Sticky scroll would inherit the transparent editor background and draw over the code.
      "editorStickyScroll.background": "#FCFBF8",
      "editorStickyScrollHover.background": "#F1F4F8",
      "editorStickyScroll.shadow": "#24395B1F",
      "editorStickyScrollGutter.background": "#FCFBF8",
      "editorWidget.background": "#FFFFFFF2",
      "editorWidget.border": "#24395B1F",
      "editorSuggestWidget.background": "#FFFFFFF5",
      "editorSuggestWidget.border": "#24395B1F",
      "editorSuggestWidget.selectedBackground": "#4379A21F",
      "editorHoverWidget.background": "#FFFFFFF5",
      "editorHoverWidget.border": "#24395B1F",
    },
  });
}
