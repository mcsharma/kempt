"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { TaskType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { usableRepositoryWhere } from "@/lib/repositories";
import { requireUser } from "@/lib/session";
import {
  campaignFormSchema,
  parsePathRules,
  type CampaignField,
  type CampaignFormState,
  type TaskOptions,
} from "./campaign-config";

function fieldErrors(error: z.ZodError): CampaignFormState {
  const errors: NonNullable<CampaignFormState["fieldErrors"]> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as CampaignField;
    errors[field] ??= issue.message;
  }
  return { fieldErrors: errors };
}

type Parsed =
  | { ok: false; state: CampaignFormState }
  | {
      ok: true;
      repositoryId: string;
      data: Omit<Prisma.CampaignUncheckedCreateInput, "userId" | "repositoryId">;
    };

/** Validates the form and turns it into Campaign columns (without repositoryId). */
async function parse(formData: FormData, userId: string): Promise<Parsed> {
  const parsed = campaignFormSchema.safeParse({
    name: formData.get("name") ?? "",
    repositoryId: formData.get("repositoryId") ?? "",
    runbookId: formData.get("runbookId") ?? "",
    pathRules: formData.get("pathRules") ?? "",
    taskType: formData.get("taskType") ?? undefined,
    lintRule: formData.get("lintRule") ?? "",
    scheduleEnabled: formData.get("scheduleEnabled") === "true",
    scheduleDays: formData.getAll("scheduleDays"),
    scheduleHour: formData.get("scheduleHour") ?? "",
    timezone: formData.get("timezone") ?? "",
    changeRequestsPerRun: formData.get("changeRequestsPerRun") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, state: fieldErrors(parsed.error) };
  }

  const {
    name,
    repositoryId,
    runbookId,
    taskType,
    lintRule,
    pathRules,
    scheduleEnabled,
    scheduleDays,
    scheduleHour,
    timezone,
    changeRequestsPerRun,
  } = parsed.data;

  const paths = parsePathRules(pathRules);
  if (!paths.ok) {
    return { ok: false, state: { fieldErrors: { pathRules: paths.error } } };
  }

  // The runbook comes from the form, so make sure it is this user's.
  const runbook = await prisma.runbook.findFirst({
    where: { id: runbookId, userId },
    select: { id: true },
  });
  if (!runbook) {
    return { ok: false, state: { fieldErrors: { runbookId: "Choose a runbook" } } };
  }

  const taskOptions: TaskOptions = taskType === TaskType.LINT_FIX ? { lintRule } : {};

  return {
    ok: true,
    repositoryId,
    data: {
      name,
      runbookId,
      includePaths: paths.includePaths,
      excludePaths: paths.excludePaths,
      taskType,
      taskOptions,
      scheduleDays: scheduleEnabled ? scheduleDays : [],
      scheduleHour: scheduleEnabled ? Number(scheduleHour) : null,
      timezone: scheduleEnabled ? timezone : null,
      changeRequestsPerRun,
    },
  };
}

export async function createCampaign(
  _prev: CampaignFormState,
  formData: FormData,
): Promise<CampaignFormState> {
  const user = await requireUser();
  const result = await parse(formData, user.id);
  if (!result.ok) {
    return result.state;
  }

  // Only repositories from an installation this user connected, still accessible.
  const repository = await prisma.repository.findFirst({
    where: { id: result.repositoryId, ...usableRepositoryWhere(user.id) },
    select: { id: true },
  });
  if (!repository) {
    return { fieldErrors: { repositoryId: "Choose a repository" } };
  }

  const { id } = await prisma.campaign.create({
    data: { ...result.data, userId: user.id, repositoryId: repository.id },
    select: { id: true },
  });

  revalidatePath("/campaigns", "layout");
  redirect(`/campaigns/${id}`);
}

export async function updateCampaign(
  id: string,
  _prev: CampaignFormState,
  formData: FormData,
): Promise<CampaignFormState> {
  const user = await requireUser();
  const result = await parse(formData, user.id);
  if (!result.ok) {
    return result.state;
  }

  // The repository can't change after creation, so the submitted one is ignored.
  // Scoped by userId and active status so one user can never edit another's or an archived campaign.
  const { count } = await prisma.campaign.updateMany({
    where: { id, userId: user.id, archivedAt: null },
    data: result.data,
  });
  if (count === 0) {
    return { error: "Campaign not found" };
  }

  revalidatePath("/campaigns", "layout");
  return { savedAt: Date.now() };
}

export async function deleteCampaign(id: string) {
  const user = await requireUser();
  // Soft-delete (archive) so change requests and tasks keep their required campaignId edge.
  await prisma.campaign.updateMany({
    where: { id, userId: user.id, archivedAt: null },
    data: { archivedAt: new Date() },
  });
  revalidatePath("/campaigns", "layout");
  redirect("/campaigns");
}
