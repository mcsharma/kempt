import "server-only";
import { prisma } from "@/lib/db";
import { formatPathRules, readTaskOptions, type UseCaseFormValues } from "./use-case-config";

/** Repositories from installations this user connected (not suspended), for the picker. */
export async function listRepositoryOptions(userId: string) {
  const repositories = await prisma.repository.findMany({
    where: { installation: { installedById: userId, suspendedAt: null } },
    select: { id: true, fullName: true },
    orderBy: { fullName: "asc" },
  });
  return repositories.map((r) => ({ id: r.id, label: r.fullName }));
}

export async function listRunbookOptions(userId: string) {
  const runbooks = await prisma.runbook.findMany({
    where: { userId },
    select: { id: true, title: true },
    orderBy: { title: "asc" },
  });
  return runbooks.map((r) => ({ id: r.id, label: r.title }));
}

/** A stored use case, ready for the edit form. Scoped by userId. */
export async function getUseCaseForEdit(id: string, userId: string) {
  const useCase = await prisma.useCase.findFirst({
    where: { id, userId },
    include: { repository: { select: { fullName: true } } },
  });
  if (!useCase) return null;

  const values: UseCaseFormValues = {
    name: useCase.name,
    repositoryId: useCase.repositoryId,
    runbookId: useCase.runbookId,
    pathRules: formatPathRules(useCase.includePaths, useCase.excludePaths),
    taskType: useCase.taskType,
    lintRule: readTaskOptions(useCase.taskOptions).lintRule ?? "",
    scheduleDays: useCase.scheduleDays,
    scheduleHour: useCase.scheduleHour,
    timezone: useCase.timezone,
    changesetsPerRun: useCase.changesetsPerRun,
  };
  return {
    id: useCase.id,
    updatedAt: useCase.updatedAt,
    repository: { id: useCase.repositoryId, label: useCase.repository.fullName },
    values,
  };
}
