-- CreateEnum
CREATE TYPE "ChangesetStatus" AS ENUM ('PENDING', 'RUNNING', 'IN_REVIEW', 'MERGED', 'ABANDONED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "use_cases" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "use_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" TEXT NOT NULL,
    "useCaseId" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "lineStart" INTEGER,
    "lineEnd" INTEGER,
    "commitHash" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "changesetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "changesets" (
    "id" TEXT NOT NULL,
    "useCaseId" TEXT NOT NULL,
    "status" "ChangesetStatus" NOT NULL DEFAULT 'PENDING',
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "changesets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_claims" (
    "useCaseId" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "changesetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "file_claims_pkey" PRIMARY KEY ("useCaseId","filePath")
);

-- CreateIndex
CREATE INDEX "use_cases_userId_idx" ON "use_cases"("userId");

-- CreateIndex
CREATE INDEX "use_cases_repositoryId_idx" ON "use_cases"("repositoryId");

-- CreateIndex
CREATE INDEX "tasks_useCaseId_fingerprint_idx" ON "tasks"("useCaseId", "fingerprint");

-- CreateIndex
CREATE INDEX "tasks_changesetId_idx" ON "tasks"("changesetId");

-- CreateIndex
CREATE INDEX "changesets_useCaseId_status_idx" ON "changesets"("useCaseId", "status");

-- CreateIndex
CREATE INDEX "file_claims_changesetId_idx" ON "file_claims"("changesetId");

-- AddForeignKey
ALTER TABLE "use_cases" ADD CONSTRAINT "use_cases_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "use_cases" ADD CONSTRAINT "use_cases_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_useCaseId_fkey" FOREIGN KEY ("useCaseId") REFERENCES "use_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_changesetId_fkey" FOREIGN KEY ("changesetId") REFERENCES "changesets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "changesets" ADD CONSTRAINT "changesets_useCaseId_fkey" FOREIGN KEY ("useCaseId") REFERENCES "use_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_claims" ADD CONSTRAINT "file_claims_useCaseId_fkey" FOREIGN KEY ("useCaseId") REFERENCES "use_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_claims" ADD CONSTRAINT "file_claims_changesetId_fkey" FOREIGN KEY ("changesetId") REFERENCES "changesets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
