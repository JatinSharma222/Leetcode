import { z } from "zod";
import {
  MAX_CODE_LENGTH,
  MAX_CUSTOM_TEST_CASE_LENGTH,
  MAX_CUSTOM_TEST_CASES,
  SUPPORTED_LANGUAGES,
} from "./languages";

const required = (field: string) => ({ required_error: `${field} is required` });

export const submitCodeSchema = z.object({
  code: z
    .string(required("code"))
    .min(1, "code is required")
    .max(MAX_CODE_LENGTH, `Code submission exceeds maximum size limit (${MAX_CODE_LENGTH / 1000}KB)`),
  language: z.enum(SUPPORTED_LANGUAGES, {
    errorMap: () => ({ message: `Unsupported language. Allowed: ${SUPPORTED_LANGUAGES.join(", ")}` }),
  }),
  questionId: z.string(required("questionId")).min(1, "questionId is required"),
});
export type SubmitCodeRequest = z.infer<typeof submitCodeSchema>;

export const runCodeSchema = submitCodeSchema.extend({
  customTestCases: z
    .array(
      z
        .string()
        .max(MAX_CUSTOM_TEST_CASE_LENGTH, `Each custom test case cannot exceed ${MAX_CUSTOM_TEST_CASE_LENGTH.toLocaleString("en-US")} characters.`),
      { invalid_type_error: "customTestCases must be an array of strings" },
    )
    .max(MAX_CUSTOM_TEST_CASES, `A maximum of ${MAX_CUSTOM_TEST_CASES} custom test cases can be submitted per run.`)
    .optional(),
});
export type RunCodeRequest = z.infer<typeof runCodeSchema>;
