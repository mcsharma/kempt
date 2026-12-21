import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { LayoutGrid, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TaskType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { repositoryAccessProblem, repositoryAccessSelect } from "@/lib/repositories";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { describeSchedule, readTaskOptions, taskTypeLabel } from "./use-case-config";

export const metadata: Metadata = { title: "Use cases" };

const primaryButton = cn(
  buttonVariants({ size: "lg" }),
  "gap-[7px] px-3 text-[13px] font-semibold",
);

export default function UseCasesPage() {
  return (
    <div className="flex flex-col gap-[22px]">
      <header className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-3xl leading-[42px] font-bold tracking-[-0.03em]">Use cases</h1>
          <p className="text-[13px] leading-[18px] text-zinc-600">
            Schedule agents to fix recurring issues across your repositories.
          </p>
        </div>
        <Link href="/use-cases/new" className={primaryButton}>
          <Plus />
          New use case
        </Link>
      </header>

      <Suspense fallback={<Skeleton className="h-[240px] w-full" />}>
        <UseCaseList />
      </Suspense>
    </div>
  );
}

async function UseCaseList() {
  const user = await requireUser();
  const useCases = await prisma.useCase.findMany({
    where: { userId: user.id },
    select: {
      id: true,
      name: true,
      taskType: true,
      taskOptions: true,
      scheduleDays: true,
      scheduleHour: true,
      timezone: true,
      changesetsPerRun: true,
      repository: { select: { fullName: true, ...repositoryAccessSelect } },
    },
    orderBy: { name: "asc" },
  });

  if (useCases.length === 0) {
    return (
      <Empty className="h-[240px] flex-none gap-[15px] rounded-lg border border-solid bg-zinc-50 p-8">
        <EmptyHeader className="max-w-[420px] gap-1.5">
          <EmptyMedia
            variant="icon"
            className="mb-[9px] size-[46px] rounded-lg bg-indigo-50 text-indigo-700 [&_svg:not([class*='size-'])]:size-[23px]"
          >
            <LayoutGrid strokeWidth={1.5} />
          </EmptyMedia>
          <EmptyTitle className="text-xl leading-7 font-semibold tracking-normal">
            No use cases yet
          </EmptyTitle>
          <EmptyDescription className="text-[13px] leading-[18px] text-zinc-600">
            Create a use case to define a recurring fix, choose a schedule, and have Kempt open pull
            requests for review.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link href="/use-cases/new" className={primaryButton}>
            <Plus />
            Create use case
          </Link>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="self-end text-xs text-muted-foreground">
        {useCases.length} use case{useCases.length === 1 ? "" : "s"}
      </p>
      <div className="overflow-hidden rounded-lg border">
        <Table className="text-[13px]">
          <TableHeader className="bg-zinc-50">
            <TableRow className="text-xs">
              <TableHead className="h-10 px-4 font-semibold">Name</TableHead>
              <TableHead className="h-10 font-semibold">Repository</TableHead>
              <TableHead className="h-10 font-semibold">Task</TableHead>
              <TableHead className="h-10 font-semibold">Schedule</TableHead>
              <TableHead className="h-10 pr-4 text-right font-semibold">PRs per run</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {useCases.map((useCase) => {
              const accessProblem = repositoryAccessProblem(useCase.repository);
              const lintRule =
                useCase.taskType === TaskType.LINT_FIX
                  ? readTaskOptions(useCase.taskOptions).lintRule
                  : undefined;
              return (
                <TableRow key={useCase.id} className="relative">
                  <TableCell className="h-14 px-4 font-semibold">
                    {/* The link covers the whole row. */}
                    <Link
                      href={`/use-cases/${useCase.id}`}
                      className="after:absolute after:inset-0 hover:underline"
                    >
                      {useCase.name}
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {useCase.repository.fullName}
                    {accessProblem && (
                      <Badge
                        variant="destructive"
                        title={accessProblem}
                        className="ml-2 font-sans text-[11px]"
                      >
                        No access
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {taskTypeLabel(useCase.taskType)}
                    {lintRule && (
                      <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                        {lintRule}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {describeSchedule(useCase.scheduleDays, useCase.scheduleHour)}
                    <span className="block text-xs text-muted-foreground">{useCase.timezone}</span>
                  </TableCell>
                  <TableCell className="pr-4 text-right tabular-nums">
                    {useCase.changesetsPerRun}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
