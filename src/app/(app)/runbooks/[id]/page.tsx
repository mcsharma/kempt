import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import { Skeleton } from "@/components/ui/skeleton";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { deleteRunbook, updateRunbook } from "../actions";
import { RunbookForm } from "../runbook-form";

export const metadata: Metadata = { title: "Edit runbook" };

export default function EditRunbookPage({ params }: PageProps<"/runbooks/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[642px] w-full" />}>
      <RunbookEditor params={params} />
    </Suspense>
  );
}

async function RunbookEditor({ params }: Pick<PageProps<"/runbooks/[id]">, "params">) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const runbook = await prisma.runbook.findFirst({
    where: { id, userId: user.id },
    select: { id: true, title: true, slug: true, contentMd: true },
  });
  if (!runbook) notFound();

  return (
    <RunbookForm
      // Remount when switching runbooks or after a save, so the form shows stored values.
      key={`${runbook.id}:${runbook.slug}:${runbook.title}`}
      heading="Edit runbook"
      action={updateRunbook.bind(null, runbook.id)}
      initial={runbook}
      submitLabel="Save"
      secondaryAction={
        <DeleteButton
          title={runbook.title}
          noun="runbook"
          action={deleteRunbook.bind(null, runbook.id)}
        />
      }
    />
  );
}
