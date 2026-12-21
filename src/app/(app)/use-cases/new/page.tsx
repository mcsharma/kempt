import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { createUseCase } from "../actions";
import { listRepositoryOptions, listRunbookOptions } from "../form-data";
import { NEW_USE_CASE } from "../use-case-config";
import { UseCaseForm } from "../use-case-form";

export const metadata: Metadata = { title: "New use case" };

export default function NewUseCasePage() {
  return (
    <Suspense fallback={<Skeleton className="h-[720px] w-full" />}>
      <NewUseCase />
    </Suspense>
  );
}

async function NewUseCase() {
  const user = await requireUser();
  const [repositories, runbooks] = await Promise.all([
    listRepositoryOptions(user.id),
    listRunbookOptions(user.id),
  ]);

  if (repositories.length === 0 || runbooks.length === 0) {
    return (
      <Card className="mx-auto mt-8 w-full max-w-[520px] rounded-lg shadow-none ring-border">
        <CardHeader>
          <CardTitle className="text-xl font-semibold">Before you create a use case</CardTitle>
          <CardDescription className="text-[13px]">
            A use case needs a repository to work on and a runbook for agents to follow.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {repositories.length === 0 && (
            <Prerequisite href="/repositories" label="Connect a repository" />
          )}
          {runbooks.length === 0 && <Prerequisite href="/runbooks/new" label="Write a runbook" />}
        </CardContent>
      </Card>
    );
  }

  return (
    <UseCaseForm
      heading="New use case"
      action={createUseCase}
      initial={NEW_USE_CASE}
      repositories={repositories}
      runbooks={runbooks}
      submitLabel="Create use case"
    />
  );
}

function Prerequisite({ href, label }: { href: "/repositories" | "/runbooks/new"; label: string }) {
  return (
    <Link
      href={href}
      className={cn(buttonVariants({ variant: "outline" }), "h-9 justify-between text-[13px]")}
    >
      {label}
      <ArrowRight />
    </Link>
  );
}
