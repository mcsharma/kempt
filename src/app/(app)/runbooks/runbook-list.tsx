import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { RunbookListNav } from "./runbook-list-nav";

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

function editedLabel(date: Date, now: number) {
  const seconds = Math.round((date.getTime() - now) / 1000);
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size)
      return `Edited ${relative.format(Math.round(seconds / size), unit)}`;
  }
  return "Edited just now";
}

async function listRunbooks(userId: string) {
  const runbooks = await prisma.runbook.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, slug: true, updatedAt: true },
  });
  const now = Date.now();
  return runbooks.map(({ id, title, slug, updatedAt }) => ({
    id,
    title,
    slug,
    edited: editedLabel(updatedAt, now),
  }));
}

/** The left-hand list. Renders nothing when the user has no runbooks. */
export async function RunbookList() {
  const user = await requireUser();
  const runbooks = await listRunbooks(user.id);
  if (runbooks.length === 0) return null;
  return <RunbookListNav runbooks={runbooks} />;
}
