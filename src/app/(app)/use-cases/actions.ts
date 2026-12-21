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
  parsePathRules,
  useCaseFormSchema,
  type TaskOptions,
  type UseCaseField,
  type UseCaseFormState,
} from "./use-case-config";

function fieldErrors(error: z.ZodError): UseCaseFormState {
  const errors: NonNullable<UseCaseFormState["fieldErrors"]> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as UseCaseField;
    errors[field] ??= issue.message;
  }
  return { fieldErrors: errors };
}

type Parsed =
  | { ok: false; state: UseCaseFormState }
  | {
      ok: true;
      repositoryId: string;
      data: Omit<Prisma.UseCaseUncheckedCreateInput, "userId" | "repositoryId">;
    };

/** Validates the form and turns it into UseCase columns (without repositoryId). */
async function parse(formData: FormData, userId: string): Promise<Parsed> {
  const parsed = useCaseFormSchema.safeParse({
    name: formData.get("name") ?? "",
    repositoryId: formData.get("repositoryId") ?? "",
    runbookId: formData.get("runbookId") ?? "",
    pathRules: formData.get("pathRules") ?? "",
    taskType: formData.get("taskType") ?? undefined,
    lintRule: formData.get("lintRule") ?? "",
    scheduleDays: formData.getAll("scheduleDays"),
    scheduleHour: formData.get("scheduleHour") ?? "",
    timezone: formData.get("timezone") ?? "",
    changesetsPerRun: formData.get("changesetsPerRun") ?? "",
  });
  if (!parsed.success) return { ok: false, state: fieldErrors(parsed.error) };

  const { name, repositoryId, runbookId, taskType, lintRule, pathRules, ...schedule } = parsed.data;

  const paths = parsePathRules(pathRules);
  if (!paths.ok) return { ok: false, state: { fieldErrors: { pathRules: paths.error } } };

  // The runbook comes from the form, so make sure it is this user's.
  const runbook = await prisma.runbook.findFirst({
    where: { id: runbookId, userId },
    select: { id: true },
  });
  if (!runbook) return { ok: false, state: { fieldErrors: { runbookId: "Choose a runbook" } } };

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
      ...schedule,
    },
  };
}

export async function createUseCase(
  _prev: UseCaseFormState,
  formData: FormData,
): Promise<UseCaseFormState> {
  const user = await requireUser();
  const result = await parse(formData, user.id);
  if (!result.ok) return result.state;

  // Only repositories from an installation this user connected, still accessible.
  const repository = await prisma.repository.findFirst({
    where: { id: result.repositoryId, ...usableRepositoryWhere(user.id) },
    select: { id: true },
  });
  if (!repository) return { fieldErrors: { repositoryId: "Choose a repository" } };

  const { id } = await prisma.useCase.create({
    data: { ...result.data, userId: user.id, repositoryId: repository.id },
    select: { id: true },
  });

  revalidatePath("/use-cases", "layout");
  redirect(`/use-cases/${id}`);
}

export async function updateUseCase(
  id: string,
  _prev: UseCaseFormState,
  formData: FormData,
): Promise<UseCaseFormState> {
  const user = await requireUser();
  const result = await parse(formData, user.id);
  if (!result.ok) return result.state;

  // The repository can't change after creation, so the submitted one is ignored.
  // Scoped by userId so one user can never edit another's use case.
  const { count } = await prisma.useCase.updateMany({
    where: { id, userId: user.id },
    data: result.data,
  });
  if (count === 0) return { error: "Use case not found" };

  revalidatePath("/use-cases", "layout");
  return { savedAt: Date.now() };
}

export async function deleteUseCase(id: string) {
  const user = await requireUser();
  await prisma.useCase.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/use-cases", "layout");
  redirect("/use-cases");
}
