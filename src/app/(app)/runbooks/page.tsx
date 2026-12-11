import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookText, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Runbooks" };

export default function RunbooksPage() {
  return (
    <Suspense>
      <RunbooksIndex />
    </Suspense>
  );
}

async function RunbooksIndex() {
  const user = await requireUser();
  const count = await prisma.runbook.count({ where: { userId: user.id } });

  if (count === 0) {
    return (
      <Empty className="h-[340px] flex-none gap-[15px] rounded-lg border border-solid bg-zinc-50 p-8">
        <EmptyHeader className="max-w-[420px] gap-1.5">
          <EmptyMedia
            variant="icon"
            className="mb-[9px] size-[46px] rounded-lg bg-indigo-50 text-indigo-700 [&_svg:not([class*='size-'])]:size-[23px]"
          >
            <BookText strokeWidth={1.5} />
          </EmptyMedia>
          <EmptyTitle className="text-xl leading-7 font-semibold tracking-normal">
            No runbooks yet
          </EmptyTitle>
          <EmptyDescription className="text-[13px] leading-[18px] text-zinc-600">
            Create a runbook to tell agents what to change, what to avoid, and how to verify their
            work.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link
            href="/runbooks/new"
            className={cn(buttonVariants({ size: "lg" }), "gap-2 px-3 text-[13px] font-semibold")}
          >
            <Plus />
            Create runbook
          </Link>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <Card className="flex-1 items-center justify-center rounded-lg text-[13px] text-muted-foreground shadow-none ring-border lg:min-h-[642px]">
      Select a runbook to edit it, or create a new one.
    </Card>
  );
}
