import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { RunbookList } from "./runbook-list";

/**
 * Split view: the runbook list stays on the left while the right side shows the
 * selected runbook, the "new" form, or a prompt. With no runbooks the list renders
 * nothing and the right side takes the full width.
 */
export default function RunbooksLayout({ children }: LayoutProps<"/runbooks">) {
  return (
    <div className="flex flex-col gap-[22px]">
      <header className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-3xl leading-[42px] font-bold tracking-[-0.03em]">Runbooks</h1>
          <p className="text-[13px] leading-[18px] text-zinc-600">
            Write and manage instructions your coding agents follow.
          </p>
        </div>
        <Link
          href="/runbooks/new"
          className={cn(buttonVariants({ size: "lg" }), "gap-[7px] px-3 text-[13px] font-semibold")}
        >
          <Plus />
          New runbook
        </Link>
      </header>

      <div className="flex flex-col gap-4 lg:flex-row">
        <Suspense fallback={<Skeleton className="h-[642px] w-full shrink-0 lg:w-[282px]" />}>
          <RunbookList />
        </Suspense>
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}
