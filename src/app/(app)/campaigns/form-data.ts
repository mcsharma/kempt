import "server-only";
import { prisma } from "@/lib/db";
import {
  repositoryAccessProblem,
  repositoryAccessSelect,
  usableRepositoryWhere,
} from "@/lib/repositories";
import { formatPathRules, readTaskOptions, type CampaignFormValues } from "./campaign-config";

/** Repositories this user can start new work on, for the picker. */
export async function listRepositoryOptions(userId: string) {
  const repositories = await prisma.repository.findMany({
    where: usableRepositoryWhere(userId),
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

/** A stored active campaign, ready for the edit form. Scoped by userId. */
export async function getCampaignForEdit(id: string, userId: string) {
  const campaign = await prisma.campaign.findFirst({
    where: { id, userId, archivedAt: null },
    include: { repository: { select: { fullName: true, ...repositoryAccessSelect } } },
  });
  if (!campaign) {
    return null;
  }

  const values: CampaignFormValues = {
    name: campaign.name,
    repositoryId: campaign.repositoryId,
    runbookId: campaign.runbookId,
    pathRules: formatPathRules(campaign.includePaths, campaign.excludePaths),
    taskType: campaign.taskType,
    lintRule: readTaskOptions(campaign.taskOptions).lintRule ?? "",
    scheduleDays: campaign.scheduleDays,
    scheduleHour: campaign.scheduleHour,
    timezone: campaign.timezone,
    changeRequestsPerRun: campaign.changeRequestsPerRun,
  };
  return {
    id: campaign.id,
    updatedAt: campaign.updatedAt,
    repository: { id: campaign.repositoryId, label: campaign.repository.fullName },
    accessProblem: repositoryAccessProblem(campaign.repository),
    values,
  };
}
