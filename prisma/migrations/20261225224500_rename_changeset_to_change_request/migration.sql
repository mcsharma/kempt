-- Non-destructive rename of Changeset -> ChangeRequest preserving existing rows.

-- RenameEnum
ALTER TYPE "ChangesetStatus" RENAME TO "ChangeRequestStatus";

-- RenameTable & Constraints / Indexes
ALTER TABLE "changesets" RENAME TO "change_requests";
ALTER TABLE "change_requests" RENAME CONSTRAINT "changesets_pkey" TO "change_requests_pkey";
ALTER TABLE "change_requests" RENAME CONSTRAINT "changesets_repositoryId_fkey" TO "change_requests_repositoryId_fkey";
ALTER TABLE "change_requests" RENAME CONSTRAINT "changesets_runbookId_fkey" TO "change_requests_runbookId_fkey";
ALTER TABLE "change_requests" RENAME CONSTRAINT "changesets_useCaseId_fkey" TO "change_requests_useCaseId_fkey";
ALTER TABLE "change_requests" RENAME CONSTRAINT "changesets_userId_fkey" TO "change_requests_userId_fkey";
ALTER INDEX "changesets_repositoryId_idx" RENAME TO "change_requests_repositoryId_idx";
ALTER INDEX "changesets_runbookId_idx" RENAME TO "change_requests_runbookId_idx";
ALTER INDEX "changesets_useCaseId_status_idx" RENAME TO "change_requests_useCaseId_status_idx";
ALTER INDEX "changesets_userId_status_idx" RENAME TO "change_requests_userId_status_idx";

-- RenameColumn on use_cases
ALTER TABLE "use_cases" RENAME COLUMN "changesetsPerRun" TO "changeRequestsPerRun";

-- RenameColumn / Constraint / Index on tasks
ALTER TABLE "tasks" RENAME COLUMN "changesetId" TO "changeRequestId";
ALTER TABLE "tasks" RENAME CONSTRAINT "tasks_changesetId_fkey" TO "tasks_changeRequestId_fkey";
ALTER INDEX "tasks_changesetId_idx" RENAME TO "tasks_changeRequestId_idx";

-- RenameColumn / Constraint / Index on file_claims
ALTER TABLE "file_claims" RENAME COLUMN "changesetId" TO "changeRequestId";
ALTER TABLE "file_claims" RENAME CONSTRAINT "file_claims_changesetId_fkey" TO "file_claims_changeRequestId_fkey";
ALTER INDEX "file_claims_changesetId_idx" RENAME TO "file_claims_changeRequestId_idx";
