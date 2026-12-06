export const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

export const WORKER_CONCURRENCY = Math.max(1, Number(process.env.WORKER_CONCURRENCY) || 2);

/** Default per-test wall-clock limit. */
export const TLE_MS = 5000;

/** Sandbox resource limits for running user code. */
export const DOCKER_MEMORY = "128m";
export const DOCKER_CPUS = "0.5";
export const DOCKER_PIDS_LIMIT = "64";

/** Cap on captured stdout/stderr per process. */
export const MAX_OUTPUT_BUFFER_BYTES = 256 * 1024;

export const SUPPORTED_LANGUAGES = ["cpp", "javascript", "python"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

/** Mutable: the worker falls back to un-prefixed image names at startup if needed. */
export const DOCKER_IMAGE_BY_LANGUAGE: Record<Language, string> = {
  cpp: "leetcode-sandbox-cpp",
  javascript: "leetcode-sandbox-javascript",
  python: "leetcode-sandbox-python",
};

export const EXTENSION_BY_LANGUAGE: Record<Language, string> = {
  cpp: "cpp",
  javascript: "js",
  python: "py",
};

export function isSupportedLanguage(language: unknown): language is Language {
  return typeof language === "string" && (SUPPORTED_LANGUAGES as readonly string[]).includes(language);
}
