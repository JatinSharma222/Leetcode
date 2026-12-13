import type {
  Question,
  QuestionListResult,
  Submission,
  SubmissionDetail,
  SubmissionListResult,
  RunResultResponse,
  SubmissionStreamEvent,
  UserStats,
  LeaderboardResult,
  UserProfile,
} from "./types";
import { scopedStorageKey } from "./storage";

const BOOKMARK_STORAGE_KEY = "ateliercode:bookmarks:v2";
const LEGACY_BOOKMARK_STORAGE_KEY = "bookmarked_problems";

function readPublicApiUrl(): string | undefined {
  try {
    // Bun replaces this expression with the literal value when bundling.
    return process.env.BUN_PUBLIC_API_URL;
  } catch {
    // Not inlined: `process` does not exist in the browser.
    return undefined;
  }
}

export function getApiBaseUrl(): string {
  // 1. Explicit override, inlined at bundle time from BUN_PUBLIC_API_URL
  const envUrl = readPublicApiUrl();
  if (typeof envUrl === "string" && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/\/+$/, "");
  }

  // 2. Dynamic browser environment detection
  if (typeof window !== "undefined" && window.location) {
    const { hostname } = window.location;
    // When developing locally on localhost/127.0.0.1, connect directly to backend port 3001
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return "http://localhost:3001";
    }
    // When accessed through any public domain, DuckDNS, or remote IP, use relative path (same-origin Nginx proxy)
    return "";
  }

  return "";
}

export const API_BASE_URL = getApiBaseUrl();

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getSavedUsername(): string | null {
  return localStorage.getItem("username");
}

export function setSavedUsername(username: string) {
  localStorage.setItem("username", username);
}

export function getAuthToken(): string | null {
  return localStorage.getItem("token");
}

export function setAuthToken(token: string) {
  localStorage.setItem("token", token);
}

export function clearAuthToken() {
  clearAuthSession();
}

export function clearAuthSession() {
  localStorage.removeItem("username");
  localStorage.removeItem("token");
}

function getBookmarkStorageKey(): string {
  return scopedStorageKey(BOOKMARK_STORAGE_KEY);
}

function migrateLegacyBookmarks() {
  try {
    const legacy = localStorage.getItem(LEGACY_BOOKMARK_STORAGE_KEY);
    if (!legacy) return;

    const key = getBookmarkStorageKey();
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, legacy);
    }
    localStorage.removeItem(LEGACY_BOOKMARK_STORAGE_KEY);
  } catch {
    // Ignore migration failures.
  }
}

export function getBookmarkedProblemIds(): string[] {
  try {
    migrateLegacyBookmarks();
    const raw = localStorage.getItem(getBookmarkStorageKey());
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function toggleBookmarkedProblem(problemId: string): boolean {
  try {
    const bookmarks = new Set(getBookmarkedProblemIds());
    let isNowBookmarked = false;
    if (bookmarks.has(problemId)) {
      bookmarks.delete(problemId);
    } else {
      bookmarks.add(problemId);
      isNowBookmarked = true;
    }
    localStorage.setItem(getBookmarkStorageKey(), JSON.stringify(Array.from(bookmarks)));
    return isNowBookmarked;
  } catch {
    return false;
  }
}

export async function fetchCurrentUser(): Promise<{ userId: string; username: string } | null> {
  try {
    const data = await apiFetch("/auth/me", {}, true);
    if (data?.user) {
      setSavedUsername(data.user.username);
      return data.user;
    }
    return null;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clearAuthSession();
    }
    return null;
  }
}

async function apiFetch(path: string, init: RequestInit = {}, requireAuth = false): Promise<any> {
  const baseUrl = getApiBaseUrl();
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...(init.body ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  const targetUrl = path.startsWith("http")
    ? path
    : `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;

  let res: Response;
  try {
    res = await fetch(targetUrl, {
      ...init,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiError("Couldn't reach the server. Check your connection and try again.", 0);
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    // no/invalid JSON body
  }

  if (!res.ok) {
    if (res.status === 401) clearAuthSession();
    throw new ApiError(data?.message || `Request failed (${res.status})`, res.status);
  }

  return data;
}

export async function signIn(username: string, password: string): Promise<{ userId: string; username: string }> {
  const data = await apiFetch("/auth/signin", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  if (data?.token) {
    setAuthToken(data.token);
  }
  const uname = data?.user?.username || username;
  setSavedUsername(uname);
  return data?.user ?? { userId: data?.user?.id || "", username: uname };
}

export async function signUp(username: string, password: string): Promise<void> {
  await apiFetch("/auth/signup", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  // Auto sign in to capture token and user session
  await signIn(username, password);
}

export async function signOut(): Promise<void> {
  try {
    await apiFetch("/auth/signout", { method: "POST" });
  } catch {
    // best-effort signout
  } finally {
    clearAuthSession();
  }
}

// ── Questions ────────────────────────────────────────────────────────────

export async function fetchQuestions(params?: {
  page?: number;
  limit?: number;
  difficulty?: string;
  search?: string;
}): Promise<QuestionListResult> {
  const searchParams = new URLSearchParams();
  if (params?.page) searchParams.set("page", params.page.toString());
  if (params?.limit) searchParams.set("limit", params.limit.toString());
  if (params?.difficulty && params.difficulty !== "All") searchParams.set("difficulty", params.difficulty);
  if (params?.search) searchParams.set("search", params.search);

  const query = searchParams.toString();
  const path = query ? `/questions?${query}` : "/questions";
  const data = await apiFetch(path);

  return {
    questions: data?.questions ?? [],
    pagination: data?.pagination ?? { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}

/** Load the full problem catalogue (up to the API maximum of 100). */
export async function fetchAllQuestions(): Promise<Question[]> {
  const { questions } = await fetchQuestions({ limit: 100 });
  return questions;
}

export async function fetchQuestionById(id: string): Promise<Question | null> {
  try {
    const data = await apiFetch(`/questions/${id}`);
    return data?.question ?? null;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

// ── Submissions ──────────────────────────────────────────────────────────

export async function fetchUserSubmissions(params?: {
  page?: number;
  limit?: number;
  questionId?: string;
  status?: string;
  language?: string;
  search?: string;
}): Promise<SubmissionListResult> {
  const searchParams = new URLSearchParams();
  if (params?.page) searchParams.set("page", params.page.toString());
  if (params?.limit) searchParams.set("limit", params.limit.toString());
  if (params?.questionId) searchParams.set("questionId", params.questionId);
  if (params?.status && params.status !== "All") searchParams.set("status", params.status);
  if (params?.language && params.language !== "All") searchParams.set("language", params.language);
  if (params?.search) searchParams.set("search", params.search);

  const query = searchParams.toString();
  const path = query ? `/submission/submissions?${query}` : "/submission/submissions";
  const data = await apiFetch(path, {}, true);

  return {
    submissions: data?.submissions ?? [],
    pagination: data?.pagination ?? { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}

export async function fetchSubmissionStats(): Promise<UserStats> {
  const data = await apiFetch("/submission/stats", {}, true);
  return data?.stats as UserStats;
}

// ── Users ────────────────────────────────────────────────────────────────

export async function fetchLeaderboard(params?: { page?: number; limit?: number }): Promise<LeaderboardResult> {
  const searchParams = new URLSearchParams();
  if (params?.page) searchParams.set("page", params.page.toString());
  if (params?.limit) searchParams.set("limit", params.limit.toString());
  const query = searchParams.toString();
  const data = await apiFetch(query ? `/users?${query}` : "/users", {}, true);
  return {
    users: data?.users ?? [],
    me: data?.me ?? null,
    totalQuestions: data?.totalQuestions ?? 0,
    pagination: data?.pagination ?? { page: 1, limit: 25, total: 0, totalPages: 1 },
  };
}

export async function fetchUserProfile(username: string): Promise<UserProfile | null> {
  try {
    const data = await apiFetch(`/users/${encodeURIComponent(username)}`, {}, true);
    return data?.profile ?? null;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export async function runCodeAPI(payload: {
  questionId: string;
  code: string;
  language: string;
  customTestCases?: string[];
}): Promise<RunResultResponse> {
  const data = await apiFetch("/submission/run", {
    method: "POST",
    body: JSON.stringify(payload),
  }, true);
  return data;
}

export async function submitCodeAPI(payload: {
  questionId: string;
  code: string;
  language: string;
}): Promise<string> {
  const data = await apiFetch("/submission/submit", { method: "POST", body: JSON.stringify(payload) }, true);
  if (!data?.submissionId) throw new ApiError("Server didn't return a submission ID.", 500);
  return data.submissionId;
}

export async function fetchSubmissionById(id: string): Promise<SubmissionDetail | null> {
  try {
    const data = await apiFetch(`/submission/${id}`, {}, true);
    return data?.submission ?? null;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

/**
 * Poll a specific submission by its ID until it leaves "Processing" status.
 * This eliminates the previous race condition where we scanned all submissions
 * and could accidentally pick up a different submission's result.
 */
export async function pollForSubmissionResult(
  submissionId: string,
  { intervalMs = 1500, timeoutMs = 30000 }: { intervalMs?: number; timeoutMs?: number } = {},
): Promise<SubmissionDetail | null> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const submission = await fetchSubmissionById(submissionId);
    if (submission && submission.status !== "Processing") {
      return submission;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return null;
}

/**
 * Stream real-time evaluation updates for a submission via Server-Sent Events (SSE).
 * Calls onEvent for compilation phase, test case progression, and final verdict.
 * Returns an unsubscribe cleanup function.
 */
export function subscribeToSubmissionStream(
  submissionId: string,
  onEvent: (event: SubmissionStreamEvent) => void,
  onError?: (error: any) => void,
): () => void {
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}/submission/${submissionId}/stream`;

  let eventSource: EventSource | null = null;
  let isClosed = false;

  try {
    eventSource = new EventSource(url, { withCredentials: true });

    eventSource.onmessage = (e) => {
      if (isClosed) return;
      try {
        const parsed: SubmissionStreamEvent = JSON.parse(e.data);
        onEvent(parsed);
        if (parsed.type === "completed") {
          isClosed = true;
          eventSource?.close();
        }
      } catch (parseErr) {
        console.error("Failed to parse SSE payload:", parseErr);
      }
    };

    eventSource.onerror = (err) => {
      if (isClosed) return;
      isClosed = true;
      eventSource?.close();
      onError?.(err);
    };
  } catch (initErr) {
    onError?.(initErr);
  }

  return () => {
    isClosed = true;
    eventSource?.close();
  };
}
