import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/session";
import { deleteUseCase, updateUseCase } from "../actions";
import { getUseCaseForEdit, listRunbookOptions } from "../form-data";
import { UseCaseForm } from "../use-case-form";

export const metadata: Metadata = { title: "Edit use case" };

export default function EditUseCasePage({ params }: PageProps<"/use-cases/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[720px] w-full" />}>
      <UseCaseEditor params={params} />
    </Suspense>
  );
}

async function UseCaseEditor({ params }: Pick<PageProps<"/use-cases/[id]">, "params">) {
  const [{ id }, user] = await Promise.all([params, requireUser()]);
  const [useCase, runbooks] = await Promise.all([
    getUseCaseForEdit(id, user.id),
    listRunbookOptions(user.id),
  ]);
  if (!useCase) notFound();

  return (
    <UseCaseForm
      // Remount after a save so the form shows the stored (normalized) values.
      key={`${useCase.id}:${useCase.updatedAt.getTime()}`}
      heading={useCase.values.name}
      repositoryLabel={useCase.repository.label}
      action={updateUseCase.bind(null, useCase.id)}
      initial={useCase.values}
      // Fixed after creation: the only option is the current one, shown disabled.
      repositories={[useCase.repository]}
      runbooks={runbooks}
      submitLabel="Save"
      warning={useCase.accessProblem}
      secondaryAction={
        <DeleteButton
          title={useCase.values.name}
          noun="use case"
          action={deleteUseCase.bind(null, useCase.id)}
          className="h-9"
        />
      }
    />
  );
}
