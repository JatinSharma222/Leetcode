-- Replace legacy Success/Failure statuses with real verdicts and add InternalError.
-- Failure rows that came from system faults become InternalError; the rest were
-- crashes of user code and become RuntimeError (matching how the UI showed them).
CREATE TYPE "SubmissionStatus_new" AS ENUM (
  'Processing',
  'Accepted',
  'WrongAnswer',
  'TLE',
  'MLE',
  'CompileError',
  'RuntimeError',
  'InternalError'
);

ALTER TABLE "Submission" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "Submission" ALTER COLUMN "status" TYPE "SubmissionStatus_new" USING (
  CASE "status"::text
    WHEN 'Success' THEN 'Accepted'
    WHEN 'Failure' THEN
      CASE
        WHEN "output" ~ '^(Worker runtime error|System error|No test cases|Unsupported language|Evaluation )'
          THEN 'InternalError'
        ELSE 'RuntimeError'
      END
    ELSE "status"::text
  END
)::"SubmissionStatus_new";

DROP TYPE "SubmissionStatus";
ALTER TYPE "SubmissionStatus_new" RENAME TO "SubmissionStatus";

ALTER TABLE "Submission" ALTER COLUMN "status" SET DEFAULT 'Processing';
