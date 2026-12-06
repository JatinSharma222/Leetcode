-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "editorial" JSONB,
ADD COLUMN     "hints" TEXT[] DEFAULT ARRAY[]::TEXT[];

