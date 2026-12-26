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
import { describeSchedule, readTaskOptions, taskTypeLabel } from "./campaign-config";

export const metadata: Metadata = { title: "Campaigns" };

const primaryButton = cn(
  buttonVariants({ size: "lg" }),
  "gap-[7px] px-3 text-[13px] font-semibold",
);

export default function CampaignsPage() {
  return (
    <div className="flex flex-col gap-[22px]">
      <header className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-3xl leading-[42px] font-bold tracking-[-0.03em]">Campaigns</h1>
          <p className="text-[13px] leading-[18px] text-zinc-600">
            Schedule agents to fix recurring issues across your repositories.
          </p>
        </div>
        <Link href="/campaigns/new" className={primaryButton}>
          <Plus />
          New campaign
        </Link>
      </header>

      <Suspense fallback={<Skeleton className="h-[240px] w-full" />}>
        <CampaignList />
      </Suspense>
    </div>
  );
}

async function CampaignList() {
  const user = await requireUser();
  const campaigns = await prisma.campaign.findMany({
    where: { userId: user.id, archivedAt: null },
    select: {
      id: true,
      name: true,
      taskType: true,
      taskOptions: true,
      scheduleDays: true,
      scheduleHour: true,
      timezone: true,
      changeRequestsPerRun: true,
      repository: { select: { fullName: true, ...repositoryAccessSelect } },
    },
    orderBy: { name: "asc" },
  });

  if (campaigns.length === 0) {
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
            No campaigns yet
          </EmptyTitle>
          <EmptyDescription className="text-[13px] leading-[18px] text-zinc-600">
            Create a campaign to define a recurring fix, choose a schedule, and have Kempt open pull
            requests for review.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link href="/campaigns/new" className={primaryButton}>
            <Plus />
            Create campaign
          </Link>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="self-end text-xs text-muted-foreground">
        {campaigns.length} campaign{campaigns.length === 1 ? "" : "s"}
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
            {campaigns.map((campaign) => {
              const accessProblem = repositoryAccessProblem(campaign.repository);
              const lintRule =
                campaign.taskType === TaskType.LINT_FIX
                  ? readTaskOptions(campaign.taskOptions).lintRule
                  : undefined;
              return (
                <TableRow key={campaign.id} className="relative">
                  <TableCell className="h-14 px-4 font-semibold">
                    {/* The link covers the whole row. */}
                    <Link
                      href={`/campaigns/${campaign.id}`}
                      className="after:absolute after:inset-0 hover:underline"
                    >
                      {campaign.name}
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {campaign.repository.fullName}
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
                    {taskTypeLabel(campaign.taskType)}
                    {lintRule && (
                      <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                        {lintRule}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {describeSchedule(campaign.scheduleDays, campaign.scheduleHour)}
                    {campaign.timezone && (
                      <span className="block text-xs text-muted-foreground">
                        {campaign.timezone}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="pr-4 text-right tabular-nums">
                    {campaign.changeRequestsPerRun}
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
