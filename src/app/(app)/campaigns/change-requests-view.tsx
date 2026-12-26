"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, Copy, ExternalLink, GitBranch, Inbox, Search, X } from "lucide-react";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AgentSessionStatus, ChangeRequestStatus, TaskType } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { taskTypeLabel } from "./campaign-config";
import type { CampaignChangeRequestItem } from "./form-data";
import { SessionViewer, sessionStatusBadgeClass, sessionStatusLabel } from "./session-viewer";

const STATUS_META: Record<
  ChangeRequestStatus,
  { label: string; pillClass: string; dotClass: string }
> = {
  [ChangeRequestStatus.IN_REVIEW]: {
    label: "In review",
    pillClass: "bg-[#EEEDFF] text-[#4338CA]",
    dotClass: "bg-[#4F46E5]",
  },
  [ChangeRequestStatus.RUNNING]: {
    label: "Running",
    pillClass: "bg-[#EFF6FF] text-[#1D4ED8]",
    dotClass: "bg-[#2563EB]",
  },
  [ChangeRequestStatus.PENDING]: {
    label: "Pending",
    pillClass: "bg-[#FEF9C3] text-[#854D0E]",
    dotClass: "bg-[#CA8A04]",
  },
  [ChangeRequestStatus.MERGED]: {
    label: "Merged",
    pillClass: "bg-[#ECFDF3] text-[#166534]",
    dotClass: "bg-[#16A34A]",
  },
  [ChangeRequestStatus.FAILED]: {
    label: "Failed",
    pillClass: "bg-[#FEF2F2] text-[#B91C1C]",
    dotClass: "bg-[#DC2626]",
  },
  [ChangeRequestStatus.ABANDONED]: {
    label: "Abandoned",
    pillClass: "bg-[#F1F1F4] text-[#555564]",
    dotClass: "bg-[#60606C]",
  },
  [ChangeRequestStatus.CANCELLED]: {
    label: "Cancelled",
    pillClass: "bg-[#F1F1F4] text-[#555564]",
    dotClass: "bg-[#60606C]",
  },
};

const STATUS_FILTER_OPTIONS = [
  { value: "ALL", label: "All statuses" },
  { value: ChangeRequestStatus.IN_REVIEW, label: "In review" },
  { value: ChangeRequestStatus.RUNNING, label: "Running" },
  { value: ChangeRequestStatus.PENDING, label: "Pending" },
  { value: ChangeRequestStatus.MERGED, label: "Merged" },
  { value: ChangeRequestStatus.FAILED, label: "Failed" },
  { value: ChangeRequestStatus.ABANDONED, label: "Abandoned" },
  { value: ChangeRequestStatus.CANCELLED, label: "Cancelled" },
] as const;

function StatusBadge({ status }: { status: ChangeRequestStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-[5px] rounded-[5px] px-[7px] py-[3px] text-[11px] leading-4 font-semibold",
        meta.pillClass,
      )}
    >
      <span className={cn("size-[5px] rounded-full", meta.dotClass)} />
      {meta.label}
    </span>
  );
}

function formatCompactDate(iso: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function formatDateWithZone(iso: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZoneName: "short",
  }).format(new Date(iso));
}

function formatLineRange(lineStart: number | null, lineEnd: number | null) {
  if (lineStart === null) {
    return "whole file";
  }
  if (lineEnd === null || lineEnd === lineStart) {
    return `line ${lineStart}`;
  }
  return `lines ${lineStart}–${lineEnd}`;
}

function countUniqueFiles(tasks: CampaignChangeRequestItem["tasks"]) {
  return new Set(tasks.map((t) => t.filePath)).size;
}

function requestHeadline(description: string) {
  const firstLine = description.split("\n")[0]?.trim() ?? description.trim();
  return firstLine || "Untitled change request";
}

function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function ChangeRequestsView({
  campaignId,
  changeRequests,
  selectedId,
  selectedSessionId,
  onSelect,
  onSelectSession,
  onViewConfiguration,
}: {
  campaignId: string;
  changeRequests: CampaignChangeRequestItem[];
  selectedId: string | null;
  selectedSessionId: string | null;
  onSelect: (id: string | null) => void;
  onSelectSession: (sessionId: string | null) => void;
  onViewConfiguration: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return changeRequests.filter((cr) => {
      if (statusFilter !== "ALL" && cr.status !== statusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      if (cr.description.toLowerCase().includes(q)) {
        return true;
      }
      if (cr.id.toLowerCase().includes(q)) {
        return true;
      }
      if (cr.baseBranch.toLowerCase().includes(q)) {
        return true;
      }
      return cr.tasks.some(
        (t) => t.filePath.toLowerCase().includes(q) || t.description.toLowerCase().includes(q),
      );
    });
  }, [changeRequests, searchQuery, statusFilter]);

  // Empty inbox (Figma frame 32:32)
  if (changeRequests.length === 0) {
    return (
      <div className="flex flex-col gap-3.5">
        <div className="space-y-0.5">
          <h2 className="text-xl leading-7 font-semibold text-[#18181B]">Change requests</h2>
          <p className="text-[13px] leading-[19px] text-[#60606C]">
            Review the batches Kempt assigned to the agent.
          </p>
        </div>

        <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 rounded-[6px] border border-[#E4E4E7] bg-white px-6 py-12 text-center">
          <div className="flex size-11 items-center justify-center rounded-[9px] bg-[#F1F0FF] text-[#4F46E5]">
            <Inbox className="size-5" strokeWidth={1.75} />
          </div>
          <div className="space-y-1">
            <h3 className="text-[17px] leading-6 font-semibold text-[#18181B]">
              No change requests yet
            </h3>
            <p className="max-w-md text-[13px] leading-[19px] text-[#60606C]">
              Change requests will appear here when a run finds work that matches this campaign.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onViewConfiguration}
              className="h-[35px] rounded-[6px] border border-[#E4E4E7] bg-white px-3 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#FAFAFB]"
            >
              View configuration
            </button>
          </div>
          <p className="pt-2 text-[11px] text-[#60606C]">
            Or seed one locally:{" "}
            <code className="rounded bg-[#F5F5F7] px-1.5 py-0.5 font-mono text-[11px] text-[#18181B]">
              pnpm agent:seed --campaign={campaignId} --file=&lt;path&gt;
              --task=&quot;&lt;desc&gt;&quot;
            </code>
          </p>
        </div>
      </div>
    );
  }

  const selected = selectedId ? (changeRequests.find((cr) => cr.id === selectedId) ?? null) : null;
  const isFiltered = searchQuery.trim().length > 0 || statusFilter !== "ALL";

  // Full-width inbox table (Figma frame 32:11)
  if (!selected) {
    return (
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-xl leading-7 font-semibold text-[#18181B]">Change requests</h2>
            <p className="text-[13px] leading-[19px] text-[#60606C]">
              Review the batches Kempt assigned to the agent.
            </p>
          </div>
          <span className="inline-flex h-6 items-center rounded-[5px] bg-[#F1F1F4] px-2 text-[11px] leading-4 font-semibold text-[#60606C]">
            {pluralize(changeRequests.length, "request")}
          </span>
        </div>

        <SearchAndFilterBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          statusFilter={statusFilter}
          onStatusChange={setStatusFilter}
        />

        <div className="overflow-x-auto rounded-[6px] border border-[#E4E4E7] bg-white">
          <div className="min-w-[780px]">
            {/* Table header */}
            <div className="grid grid-cols-[minmax(240px,2.2fr)_112px_140px_170px_110px_132px_20px] items-center border-b border-[#E4E4E7] bg-[#F5F5F7] px-4 py-[11px] text-[11px] leading-4 font-semibold text-[#60606C]">
              <span>Change request</span>
              <span>Status</span>
              <span>Assigned</span>
              <span>Agent runs</span>
              <span>Base branch</span>
              <span>Created</span>
              <span className="sr-only">Open</span>
            </div>

            {filteredRequests.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
                <p className="text-xs font-medium text-[#18181B]">
                  No change requests match your filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("ALL");
                  }}
                  className="text-xs font-semibold text-[#4338CA] hover:underline"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div role="list" aria-label="Change requests" className="divide-y divide-[#E4E4E7]">
                {filteredRequests.map((cr) => {
                  const fileCount = countUniqueFiles(cr.tasks);
                  const latestSession = cr.sessions[cr.sessions.length - 1] ?? null;
                  const latestFailed = latestSession?.status === AgentSessionStatus.FAILED;
                  return (
                    <button
                      key={cr.id}
                      type="button"
                      onClick={() => onSelect(cr.id)}
                      className="grid w-full grid-cols-[minmax(240px,2.2fr)_112px_140px_170px_110px_132px_20px] items-center px-4 py-3 text-left transition-colors hover:bg-[#FAFAFB] focus-visible:bg-[#FAFAFB] focus-visible:outline-none"
                    >
                      <div className="min-w-0 pr-4">
                        <p className="truncate text-[13px] leading-[19px] font-semibold text-[#4338CA]">
                          {requestHeadline(cr.description)}
                        </p>
                        <p
                          title={cr.id}
                          className="truncate font-mono text-[11px] leading-4 text-[#60606C]"
                        >
                          {cr.id}
                        </p>
                      </div>

                      <div>
                        <StatusBadge status={cr.status} />
                      </div>

                      <div className="text-xs leading-[17px] text-[#18181B]">
                        {pluralize(cr.tasks.length, "task")} · {pluralize(fileCount, "file")}
                      </div>

                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs leading-[17px] font-semibold text-[#18181B]">
                          {pluralize(cr.sessions.length, "run")}
                        </span>
                        <span
                          className={cn(
                            "text-[11px] leading-4",
                            latestFailed ? "text-[#B91C1C]" : "text-[#60606C]",
                          )}
                        >
                          {latestSession
                            ? `Latest: ${sessionStatusLabel(latestSession.status)}`
                            : "No runs yet"}
                        </span>
                      </div>

                      <div className="flex min-w-0 items-center gap-1.5 pr-2 font-mono text-xs text-[#60606C]">
                        <GitBranch className="size-3.5 shrink-0" strokeWidth={1.6} />
                        <span className="truncate">{cr.baseBranch}</span>
                      </div>

                      <div className="font-mono text-[11px] leading-4 text-[#60606C] tabular-nums">
                        {formatCompactDate(cr.createdAt)}
                      </div>

                      <ChevronRight
                        className="size-3.5 justify-self-end text-[#60606C]"
                        strokeWidth={1.75}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            <div className="border-t border-[#E4E4E7] px-4 py-2.5 text-[11px] leading-4 text-[#60606C]">
              {isFiltered
                ? `Showing ${filteredRequests.length} of ${pluralize(changeRequests.length, "change request")}`
                : `Showing all ${pluralize(changeRequests.length, "change request")}`}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Gmail-style split view (Figma frame 32:18)
  return (
    <div className="flex flex-col gap-[18px] lg:flex-row lg:items-start">
      {/* Pinned left list (348px) */}
      <aside className="flex w-full shrink-0 flex-col gap-2.5 lg:sticky lg:top-4 lg:w-[348px]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg leading-6 font-semibold text-[#18181B]">Change requests</h2>
          <span className="inline-flex h-6 items-center rounded-[5px] bg-[#F1F1F4] px-2 text-[11px] leading-4 font-semibold text-[#60606C]">
            {pluralize(changeRequests.length, "request")}
          </span>
        </div>

        <SearchAndFilterBar
          compact
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          statusFilter={statusFilter}
          onStatusChange={setStatusFilter}
        />

        <div className="overflow-hidden rounded-[6px] border border-[#E4E4E7] bg-white">
          {filteredRequests.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-4 py-8 text-center">
              <p className="text-xs text-[#60606C]">No matching requests</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("ALL");
                }}
                className="text-xs font-semibold text-[#4338CA] hover:underline"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <nav
              aria-label="Change requests"
              className="flex max-h-[calc(100vh-220px)] flex-col divide-y divide-[#E4E4E7] overflow-y-auto"
            >
              {filteredRequests.map((cr) => {
                const isSelected = cr.id === selected.id;
                const fileCount = countUniqueFiles(cr.tasks);
                const latestSession = cr.sessions[cr.sessions.length - 1] ?? null;
                const latestFailed = latestSession?.status === AgentSessionStatus.FAILED;
                return (
                  <button
                    key={cr.id}
                    type="button"
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => onSelect(cr.id)}
                    className={cn(
                      "flex w-full flex-col gap-1.5 px-3.5 py-3 text-left transition-colors focus-visible:outline-none",
                      isSelected
                        ? "bg-[#F1F0FF] shadow-[inset_2px_0_0_#4F46E5]"
                        : "bg-white hover:bg-[#FAFAFB]",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        title={cr.id}
                        className={cn(
                          "min-w-0 truncate font-mono text-[11px] leading-4",
                          isSelected ? "font-medium text-[#4338CA]" : "text-[#60606C]",
                        )}
                      >
                        {cr.id}
                      </span>
                      <StatusBadge status={cr.status} />
                    </div>

                    <span className="line-clamp-2 text-[13px] leading-[18px] font-semibold text-[#18181B]">
                      {requestHeadline(cr.description)}
                    </span>

                    <span className="text-[11px] leading-4 text-[#60606C]">
                      {pluralize(cr.tasks.length, "task")} · {pluralize(fileCount, "file")} ·{" "}
                      {pluralize(cr.sessions.length, "run")}
                    </span>

                    <div className="flex items-center justify-between gap-2 text-[11px] leading-4">
                      <span className={latestFailed ? "text-[#B91C1C]" : "text-[#60606C]"}>
                        {latestSession
                          ? `Latest: ${sessionStatusLabel(latestSession.status)}`
                          : "No runs yet"}
                      </span>
                      <span className="font-mono text-[#60606C] tabular-nums">
                        {formatCompactDate(cr.createdAt)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      </aside>

      {/* Right detail card */}
      <div className="min-w-0 flex-1">
        <ChangeRequestDetail
          changeRequest={selected}
          selectedSessionId={selectedSessionId}
          onSelectSession={onSelectSession}
          onClose={() => onSelect(null)}
        />
      </div>
    </div>
  );
}

function SearchAndFilterBar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  compact = false,
}: {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusChange: (value: string) => void;
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-[15px] -translate-y-1/2 text-[#60606C]"
          strokeWidth={1.6}
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search requests…"
          aria-label="Search change requests"
          className="h-[33px] w-full rounded-[6px] border border-[#E4E4E7] bg-white pr-2.5 pl-8 text-xs text-[#18181B] placeholder:text-[#60606C] focus:border-[#4F46E5] focus:outline-none"
        />
      </div>
      <Select
        value={statusFilter}
        onValueChange={(value) => {
          if (value !== null) {
            onStatusChange(value);
          }
        }}
        items={[...STATUS_FILTER_OPTIONS]}
      >
        <SelectTrigger
          aria-label="Filter by status"
          className={cn(
            "h-[33px] rounded-[6px] border-[#E4E4E7] bg-white px-2.5 text-xs font-semibold text-[#18181B] shadow-none md:text-xs",
            compact ? "w-[116px]" : "w-[132px]",
          )}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {STATUS_FILTER_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value} className="text-xs">
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ChangeRequestDetail({
  changeRequest,
  selectedSessionId,
  onSelectSession,
  onClose,
}: {
  changeRequest: CampaignChangeRequestItem;
  selectedSessionId: string | null;
  onSelectSession: (sessionId: string | null) => void;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const cliCommand = `pnpm agent --change-request=${changeRequest.id}`;

  const activeSession =
    selectedSessionId && changeRequest.sessions.some((s) => s.id === selectedSessionId)
      ? selectedSessionId
      : null;

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopied(true);
      toast.success("Copied CLI command");
      setTimeout(() => {
        setCopied(false);
      }, 2_000);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  }

  const fileCount = countUniqueFiles(changeRequest.tasks);

  return (
    <section className="overflow-hidden rounded-[6px] border border-[#E4E4E7] bg-white">
      {/* Request header */}
      <div className="flex flex-col gap-2 px-5 pt-4 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs leading-[17px] text-[#4338CA]">
              {changeRequest.id}
            </span>
            <StatusBadge status={changeRequest.status} />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail view"
            title="Back to full list"
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-[6px] border border-[#E4E4E7] bg-white text-[#60606C] transition-colors hover:bg-[#FAFAFB] hover:text-[#18181B]"
          >
            <X className="size-3.5" strokeWidth={2} />
          </button>
        </div>

        <h2 className="text-[19px] leading-[26px] font-semibold text-[#18181B]">
          {requestHeadline(changeRequest.description)}
        </h2>

        <p className="flex flex-wrap items-center gap-1.5 text-xs leading-[17px] text-[#60606C]">
          <span>{taskTypeLabel(changeRequest.taskType)}</span>
          {changeRequest.taskType === TaskType.LINT_FIX && changeRequest.lintRule && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{changeRequest.lintRule}</span>
            </>
          )}
        </p>
      </div>

      {/* Secondary underline tabs: Overview + Run #1, Run #2, ... */}
      <div className="overflow-x-auto border-b border-[#E4E4E7] px-5">
        <div role="tablist" aria-label="Change request views" className="flex items-center gap-5">
          <DetailTabButton active={activeSession === null} onClick={() => onSelectSession(null)}>
            Overview
          </DetailTabButton>
          {changeRequest.sessions.map((session) => {
            const isActive = activeSession === session.id;
            return (
              <DetailTabButton
                key={session.id}
                active={isActive}
                onClick={() => onSelectSession(session.id)}
              >
                <span>Run #{session.attempt}</span>
                <span
                  className={cn(
                    "inline-flex items-center rounded-[4px] px-[5px] py-[2px] text-[10px] leading-[14px] font-semibold",
                    sessionStatusBadgeClass(session.status),
                  )}
                >
                  {sessionStatusLabel(session.status)}
                </span>
              </DetailTabButton>
            );
          })}
        </div>
      </div>

      {/* Active panel */}
      {activeSession === null ? (
        <div className="flex flex-col gap-5 p-5">
          {/* Goal */}
          <div className="space-y-1.5">
            <h3 className="text-xs leading-[17px] font-semibold text-[#18181B]">Goal</h3>
            <p className="text-[13px] leading-[19px] whitespace-pre-wrap text-[#60606C]">
              {changeRequest.description}
            </p>
          </div>

          {/* 4-col metadata */}
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <OverviewMeta label="Base branch">
              <span className="font-mono text-xs text-[#18181B]">{changeRequest.baseBranch}</span>
            </OverviewMeta>
            <OverviewMeta label="Runbook">
              <Link
                href={`/runbooks/${changeRequest.runbook.id}`}
                className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[#4338CA] hover:underline"
              >
                <span className="truncate">{changeRequest.runbook.title}</span>
                <ExternalLink className="size-3 shrink-0" strokeWidth={1.75} />
              </Link>
            </OverviewMeta>
            <OverviewMeta label="Created">
              <span className="text-xs text-[#18181B] tabular-nums">
                {formatDateWithZone(changeRequest.createdAt)}
              </span>
            </OverviewMeta>
            <OverviewMeta label="Updated">
              <span className="text-xs text-[#18181B] tabular-nums">
                {formatDateWithZone(changeRequest.updatedAt)}
              </span>
            </OverviewMeta>
          </dl>

          {/* Assigned tasks */}
          <div className="space-y-2.5">
            <div className="flex items-baseline gap-2">
              <h3 className="text-xs leading-[17px] font-semibold text-[#18181B]">
                Assigned tasks
              </h3>
              <span className="text-[11px] leading-4 text-[#60606C]">
                {pluralize(changeRequest.tasks.length, "task")} · {pluralize(fileCount, "file")}
              </span>
            </div>

            {changeRequest.tasks.length === 0 ? (
              <p className="rounded-[6px] border border-dashed border-[#E4E4E7] p-4 text-xs text-[#60606C]">
                No individual tasks attached to this change request.
              </p>
            ) : (
              <ul className="divide-y divide-[#E4E4E7] overflow-hidden rounded-[6px] border border-[#E4E4E7] bg-white">
                {changeRequest.tasks.map((task) => (
                  <li key={task.id} className="flex flex-col gap-1 px-3.5 py-3">
                    <span className="font-mono text-xs leading-[17px] font-medium text-[#18181B]">
                      {task.filePath}
                    </span>
                    <span className="font-mono text-[11px] leading-4 text-[#60606C]">
                      {formatLineRange(task.lineStart, task.lineEnd)} · scanned at{" "}
                      {task.commitHash.slice(0, 7)}
                    </span>
                    <p className="text-xs leading-[17px] text-[#60606C]">{task.description}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Run locally */}
          <div className="space-y-2">
            <h3 className="text-xs leading-[17px] font-semibold text-[#18181B]">Run locally</h3>
            <div className="flex items-center justify-between gap-2 rounded-[6px] border border-[#E4E4E7] bg-[#FAFAFB] px-3 py-2">
              <code className="overflow-x-auto font-mono text-xs text-[#18181B]">{cliCommand}</code>
              <button
                type="button"
                onClick={copyCommand}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[5px] border border-[#E4E4E7] bg-white px-2.5 text-[11px] font-semibold text-[#18181B] transition-colors hover:bg-[#F5F5F7]"
              >
                {copied ? (
                  <>
                    <Check className="size-3 text-[#166534]" strokeWidth={2.2} />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="size-3 text-[#60606C]" strokeWidth={1.8} />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-5">
          <SessionViewer key={activeSession} sessionId={activeSession} />
        </div>
      )}
    </section>
  );
}

function DetailTabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "relative inline-flex shrink-0 items-center gap-1.5 py-2.5 text-xs leading-[17px] font-semibold transition-colors focus-visible:outline-none",
        active ? "text-[#4338CA]" : "text-[#60606C] hover:text-[#18181B]",
      )}
    >
      {children}
      <span
        className={cn(
          "absolute right-0 bottom-0 left-0 h-[2px] transition-colors",
          active ? "bg-[#4F46E5]" : "bg-transparent",
        )}
      />
    </button>
  );
}

function OverviewMeta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-[11px] leading-4 font-semibold text-[#60606C]">{label}</dt>
      <dd className="min-w-0 leading-[17px]">{children}</dd>
    </div>
  );
}
