-- CreateEnum
CREATE TYPE "OutputChecker" AS ENUM ('exact', 'tokens', 'float');

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "checker" "OutputChecker" NOT NULL DEFAULT 'exact',
ADD COLUMN     "memoryLimitMb" INTEGER NOT NULL DEFAULT 128,
ADD COLUMN     "timeLimitMs" INTEGER NOT NULL DEFAULT 2000;

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "memoryKb" INTEGER,
ADD COLUMN     "timeMs" INTEGER;

-- AlterTable
ALTER TABLE "SubmissionResult" ADD COLUMN     "memoryKb" INTEGER,
ADD COLUMN     "timeMs" INTEGER;

