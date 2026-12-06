export const SUPPORTED_LANGUAGES = ["cpp", "javascript", "python"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

export function isSupportedLanguage(language: unknown): language is Language {
  return typeof language === "string" && (SUPPORTED_LANGUAGES as readonly string[]).includes(language);
}

/** Request size limits shared by the API and the UI. */
export const MAX_CODE_LENGTH = 50_000;
export const MAX_CUSTOM_TEST_CASES = 10;
export const MAX_CUSTOM_TEST_CASE_LENGTH = 10_000;
