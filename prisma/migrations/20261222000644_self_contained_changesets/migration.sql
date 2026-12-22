/*
  Warnings:

  - Added the required column `baseBranch` to the `changesets` table without a default value. This is not possible if the table is not empty.
  - Added the required column `repositoryId` to the `changesets` table without a default value. This is not possible if the table is not empty.
  - Added the required column `runbookId` to the `changesets` table without a default value. This is not possible if the table is not empty.
  - Added the required column `taskType` to the `changesets` table without a default value. This is not possible if the table is not empty.
  - Added the required column `userId` to the `changesets` table without a default value. This is not possible if the table is not empty.
  - Added the required column `userId` to the `tasks` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "changesets" DROP CONSTRAINT "changesets_useCaseId_fkey";

-- DropForeignKey
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_useCaseId_fkey";

-- AlterTable
ALTER TABLE "changesets" ADD COLUMN     "baseBranch" TEXT NOT NULL,
ADD COLUMN     "repositoryId" TEXT NOT NULL,
ADD COLUMN     "runbookId" TEXT NOT NULL,
ADD COLUMN     "taskOptions" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "taskType" "TaskType" NOT NULL,
ADD COLUMN     "userId" TEXT NOT NULL,
ALTER COLUMN "useCaseId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "userId" TEXT NOT NULL,
ALTER COLUMN "useCaseId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "changesets_userId_status_idx" ON "changesets"("userId", "status");

-- CreateIndex
CREATE INDEX "changesets_repositoryId_idx" ON "changesets"("repositoryId");

-- CreateIndex
CREATE INDEX "changesets_runbookId_idx" ON "changesets"("runbookId");

-- CreateIndex
CREATE INDEX "tasks_userId_idx" ON "tasks"("userId");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_useCaseId_fkey" FOREIGN KEY ("useCaseId") REFERENCES "use_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "changesets" ADD CONSTRAINT "changesets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "changesets" ADD CONSTRAINT "changesets_useCaseId_fkey" FOREIGN KEY ("useCaseId") REFERENCES "use_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "changesets" ADD CONSTRAINT "changesets_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "changesets" ADD CONSTRAINT "changesets_runbookId_fkey" FOREIGN KEY ("runbookId") REFERENCES "runbooks"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
