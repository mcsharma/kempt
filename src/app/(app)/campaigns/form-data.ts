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

/** Change requests belonging to a campaign, newest first. Scoped by userId. */
export async function listCampaignChangeRequests(campaignId: string, userId: string) {
  const rows = await prisma.changeRequest.findMany({
    where: { campaignId, userId },
    select: {
      id: true,
      status: true,
      description: true,
      baseBranch: true,
      taskType: true,
      taskOptions: true,
      createdAt: true,
      updatedAt: true,
      repository: { select: { fullName: true } },
      runbook: { select: { id: true, title: true, slug: true } },
      tasks: {
        select: {
          id: true,
          filePath: true,
          lineStart: true,
          lineEnd: true,
          commitHash: true,
          description: true,
        },
        orderBy: [{ filePath: "asc" }, { lineStart: "asc" }],
      },
      sessions: {
        select: {
          id: true,
          attempt: true,
          status: true,
          model: true,
          steps: true,
          totalTokens: true,
          startedAt: true,
          finishedAt: true,
        },
        orderBy: { attempt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    description: row.description,
    baseBranch: row.baseBranch,
    taskType: row.taskType,
    lintRule: readTaskOptions(row.taskOptions).lintRule ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    repositoryFullName: row.repository.fullName,
    runbook: row.runbook,
    tasks: row.tasks,
    sessions: row.sessions.map((s) => ({
      id: s.id,
      attempt: s.attempt,
      status: s.status,
      model: s.model,
      steps: s.steps,
      totalTokens: s.totalTokens,
      startedAt: s.startedAt.toISOString(),
      finishedAt: s.finishedAt ? s.finishedAt.toISOString() : null,
    })),
  }));
}

export type CampaignChangeRequestItem = Awaited<
  ReturnType<typeof listCampaignChangeRequests>
>[number];
