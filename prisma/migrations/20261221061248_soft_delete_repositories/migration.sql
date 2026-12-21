-- DropForeignKey
ALTER TABLE "use_cases" DROP CONSTRAINT "use_cases_repositoryId_fkey";

-- DropForeignKey
ALTER TABLE "use_cases" DROP CONSTRAINT "use_cases_runbookId_fkey";

-- AlterTable
ALTER TABLE "installations" ADD COLUMN     "removedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "repositories" ADD COLUMN     "removedAt" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "use_cases" ADD CONSTRAINT "use_cases_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "use_cases" ADD CONSTRAINT "use_cases_runbookId_fkey" FOREIGN KEY ("runbookId") REFERENCES "runbooks"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
