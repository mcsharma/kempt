"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";

export type RunbookFormState = {
  error?: string;
  fieldErrors?: Partial<Record<"title" | "slug" | "contentMd", string>>;
  savedAt?: number;
};

const runbookSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120, "Keep it under 120 characters"),
  slug: z
    .string()
    .trim()
    .min(1, "Slug is required")
    .max(80, "Keep it under 80 characters")
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, numbers and single dashes only"),
  contentMd: z.string().max(100_000, "Runbook is too long (100k characters max)"),
});

function parse(formData: FormData) {
  return runbookSchema.safeParse({
    title: formData.get("title"),
    slug: formData.get("slug"),
    contentMd: formData.get("contentMd") ?? "",
  });
}

function fieldErrors(error: z.ZodError): RunbookFormState {
  const errors: RunbookFormState["fieldErrors"] = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as keyof NonNullable<RunbookFormState["fieldErrors"]>;
    errors[field] ??= issue.message;
  }
  return { fieldErrors: errors };
}

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

const slugTaken: RunbookFormState = {
  fieldErrors: { slug: "You already have a runbook with this slug" },
};

export async function createRunbook(
  _prev: RunbookFormState,
  formData: FormData,
): Promise<RunbookFormState> {
  const user = await requireUser();
  const parsed = parse(formData);
  if (!parsed.success) return fieldErrors(parsed.error);

  let id: string;
  try {
    ({ id } = await prisma.runbook.create({
      data: { ...parsed.data, userId: user.id },
      select: { id: true },
    }));
  } catch (error) {
    if (isUniqueViolation(error)) return slugTaken;
    throw error;
  }

  revalidatePath("/runbooks", "layout");
  redirect(`/runbooks/${id}`);
}

export async function updateRunbook(
  id: string,
  _prev: RunbookFormState,
  formData: FormData,
): Promise<RunbookFormState> {
  const user = await requireUser();
  const parsed = parse(formData);
  if (!parsed.success) return fieldErrors(parsed.error);

  try {
    // Scoped by userId so one user can never edit another's runbook.
    const { count } = await prisma.runbook.updateMany({
      where: { id, userId: user.id },
      data: parsed.data,
    });
    if (count === 0) return { error: "Runbook not found" };
  } catch (error) {
    if (isUniqueViolation(error)) return slugTaken;
    throw error;
  }

  revalidatePath("/runbooks", "layout");
  return { savedAt: Date.now() };
}

export async function deleteRunbook(id: string): Promise<{ error?: string }> {
  const user = await requireUser();
  // use_cases.runbookId has no ON DELETE action, so the delete would fail: say which use cases block it.
  const usedBy = await prisma.useCase.findMany({
    where: { runbookId: id, userId: user.id },
    select: { name: true },
    orderBy: { name: "asc" },
  });
  if (usedBy.length) {
    const names = usedBy.map((u) => `“${u.name}”`).join(", ");
    return {
      error: `This runbook is used by ${usedBy.length === 1 ? "the use case" : "use cases"} ${names}. Switch ${usedBy.length === 1 ? "it" : "them"} to another runbook first.`,
    };
  }
  await prisma.runbook.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/runbooks", "layout");
  redirect("/runbooks");
}
