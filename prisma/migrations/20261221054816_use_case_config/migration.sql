/*
  Warnings:

  - Added the required column `changesetsPerRun` to the `use_cases` table without a default value. This is not possible if the table is not empty.
  - Added the required column `runbookId` to the `use_cases` table without a default value. This is not possible if the table is not empty.
  - Added the required column `scheduleHour` to the `use_cases` table without a default value. This is not possible if the table is not empty.
  - Added the required column `taskType` to the `use_cases` table without a default value. This is not possible if the table is not empty.
  - Added the required column `timezone` to the `use_cases` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "TaskType" AS ENUM ('REFACTOR', 'FIX_TESTS', 'WRITE_TESTS', 'LINT_FIX', 'CODE_MIGRATION');

-- AlterTable
ALTER TABLE "use_cases" ADD COLUMN     "changesetsPerRun" INTEGER NOT NULL,
ADD COLUMN     "excludePaths" TEXT[],
ADD COLUMN     "includePaths" TEXT[],
ADD COLUMN     "runbookId" TEXT NOT NULL,
ADD COLUMN     "scheduleDays" INTEGER[],
ADD COLUMN     "scheduleHour" INTEGER NOT NULL,
ADD COLUMN     "taskOptions" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "taskType" "TaskType" NOT NULL,
ADD COLUMN     "timezone" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "use_cases_runbookId_idx" ON "use_cases"("runbookId");

-- AddForeignKey
ALTER TABLE "use_cases" ADD CONSTRAINT "use_cases_runbookId_fkey" FOREIGN KEY ("runbookId") REFERENCES "runbooks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
