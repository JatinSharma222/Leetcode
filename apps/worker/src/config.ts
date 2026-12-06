import type { Language } from "@repo/shared";

export { SUPPORTED_LANGUAGES, isSupportedLanguage, type Language } from "@repo/shared";

export const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

export const WORKER_CONCURRENCY = Math.max(1, Number(process.env.WORKER_CONCURRENCY) || 2);

/** Sandbox CPU and process limits for running user code. */
export const DOCKER_CPUS = "0.5";
export const DOCKER_PIDS_LIMIT = "64";

/** Fallback limits when a question does not define its own. */
export const DEFAULT_LIMITS = { timeLimitMs: 2000, memoryLimitMb: 128 };

/** Interpreted runtimes get proportionally more time than C++. */
export const TIME_MULTIPLIER: Record<Language, number> = {
  cpp: 1,
  javascript: 1.5,
  python: 2.5,
};

/**
 * Extra wall-clock allowance on top of the limit before the host kills
 * `docker exec`, covering exec overhead. Verdicts use the in-container time.
 */
export const EXEC_GRACE_MS = 1000;

/** Cap on captured stdout/stderr per process. */
export const MAX_OUTPUT_BUFFER_BYTES = 256 * 1024;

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
