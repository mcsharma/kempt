-- Rename UseCase -> Campaign, add soft-delete (archivedAt) on campaigns,
-- and make ChangeRequest.campaignId and Task.campaignId required (NOT NULL, ON DELETE NO ACTION).

-- Clean up any ad-hoc rows without a parent campaign before enforcing NOT NULL.
DELETE FROM "tasks" WHERE "useCaseId" IS NULL;
DELETE FROM "change_requests" WHERE "useCaseId" IS NULL;

-- RenameTable & Constraints / Indexes: use_cases -> campaigns
ALTER TABLE "use_cases" RENAME TO "campaigns";
ALTER TABLE "campaigns" ADD COLUMN "archivedAt" TIMESTAMP(3);
ALTER TABLE "campaigns" RENAME CONSTRAINT "use_cases_pkey" TO "campaigns_pkey";
ALTER TABLE "campaigns" RENAME CONSTRAINT "use_cases_repositoryId_fkey" TO "campaigns_repositoryId_fkey";
ALTER TABLE "campaigns" RENAME CONSTRAINT "use_cases_runbookId_fkey" TO "campaigns_runbookId_fkey";
ALTER TABLE "campaigns" RENAME CONSTRAINT "use_cases_userId_fkey" TO "campaigns_userId_fkey";
ALTER INDEX "use_cases_repositoryId_idx" RENAME TO "campaigns_repositoryId_idx";
ALTER INDEX "use_cases_runbookId_idx" RENAME TO "campaigns_runbookId_idx";
ALTER INDEX "use_cases_userId_idx" RENAME TO "campaigns_userId_idx";

-- RenameColumn / Index / FK on tasks (NOT NULL, ON DELETE NO ACTION)
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_useCaseId_fkey";
ALTER TABLE "tasks" RENAME COLUMN "useCaseId" TO "campaignId";
ALTER TABLE "tasks" ALTER COLUMN "campaignId" SET NOT NULL;
ALTER INDEX "tasks_useCaseId_fingerprint_idx" RENAME TO "tasks_campaignId_fingerprint_idx";
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- RenameColumn / Index / FK on change_requests (NOT NULL, ON DELETE NO ACTION)
ALTER TABLE "change_requests" DROP CONSTRAINT "change_requests_useCaseId_fkey";
ALTER TABLE "change_requests" RENAME COLUMN "useCaseId" TO "campaignId";
ALTER TABLE "change_requests" ALTER COLUMN "campaignId" SET NOT NULL;
ALTER INDEX "change_requests_useCaseId_status_idx" RENAME TO "change_requests_campaignId_status_idx";
ALTER TABLE "change_requests" ADD CONSTRAINT "change_requests_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- RenameColumn / Constraint on file_claims
ALTER TABLE "file_claims" RENAME COLUMN "useCaseId" TO "campaignId";
ALTER TABLE "file_claims" RENAME CONSTRAINT "file_claims_useCaseId_fkey" TO "file_claims_campaignId_fkey";
