"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Item = { id: string; title: string; slug: string; edited: string };

export function RunbookListNav({ runbooks }: { runbooks: Item[] }) {
  const pathname = usePathname();

  return (
    <Card className="w-full shrink-0 gap-0 rounded-lg py-0 shadow-none ring-border lg:min-h-[642px] lg:w-[282px]">
      <CardHeader className="flex h-[42px] items-center justify-between border-b bg-zinc-50 px-3.5 [.border-b]:pb-0">
        <CardTitle className="text-xs leading-[17px] font-semibold">All runbooks</CardTitle>
        <span className="font-mono text-xs text-muted-foreground">{runbooks.length}</span>
      </CardHeader>
      <nav aria-label="Runbooks" className="flex flex-col">
        {runbooks.map((runbook) => {
          const selected = pathname === `/runbooks/${runbook.id}`;
          return (
            <Link
              key={runbook.id}
              href={`/runbooks/${runbook.id}`}
              aria-current={selected ? "page" : undefined}
              className={cn(
                "flex flex-col gap-[3px] border-b p-[13px] outline-none hover:bg-zinc-50 focus-visible:bg-zinc-50",
                selected && "bg-primary/7 hover:bg-primary/7",
              )}
            >
              <span
                className={cn(
                  "truncate text-[13px] leading-[18px] font-semibold",
                  selected && "text-indigo-800",
                )}
              >
                {runbook.title}
              </span>
              <span className="truncate font-mono text-[11px] leading-[15px] text-zinc-600">
                {runbook.slug}
              </span>
              <span className="text-[11px] leading-[15px] text-muted-foreground">
                {runbook.edited}
              </span>
            </Link>
          );
        })}
      </nav>
    </Card>
  );
}
