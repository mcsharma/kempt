"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AgentSessionEventType, AgentSessionStatus } from "@/generated/prisma/enums";
import type {
  AssistantEventPayload,
  ErrorEventPayload,
  NudgeEventPayload,
  PromptEventPayload,
  SerializedAgentSessionDetail,
  SerializedSessionEvent,
  ToolCallEventPayload,
} from "@/lib/session-events";
import { cn } from "@/lib/utils";

type RunSubTab = "diff" | "trace" | "context";

const SESSION_STATUS_META: Record<AgentSessionStatus, { label: string; badgeClass: string }> = {
  [AgentSessionStatus.RUNNING]: {
    label: "Running",
    badgeClass: "bg-[#EFF6FF] text-[#1D4ED8]",
  },
  [AgentSessionStatus.SUCCEEDED]: {
    label: "Succeeded",
    badgeClass: "bg-[#ECFDF3] text-[#166534]",
  },
  [AgentSessionStatus.FAILED]: {
    label: "Failed",
    badgeClass: "bg-[#FEF2F2] text-[#B91C1C]",
  },
  [AgentSessionStatus.MAX_STEPS]: {
    label: "Max steps",
    badgeClass: "bg-[#FFF7ED] text-[#9A3412]",
  },
};

export function sessionStatusBadgeClass(status: AgentSessionStatus) {
  return SESSION_STATUS_META[status].badgeClass;
}

export function sessionStatusLabel(status: AgentSessionStatus) {
  return SESSION_STATUS_META[status].label;
}

function formatDurationMs(ms: number | null | undefined) {
  if (ms === null || ms === undefined) {
    return null;
  }
  if (ms < 1_000) {
    return `${ms} ms`;
  }
  if (ms < 60_000) {
    const secs = ms / 1_000;
    return `${secs >= 10 ? Math.round(secs) : secs.toFixed(1)} s`;
  }
  const mins = Math.floor(ms / 60_000);
  const secs = Math.round((ms % 60_000) / 1_000);
  return `${mins}m ${secs}s`;
}

function formatCompactDuration(ms: number | null | undefined) {
  if (ms === null || ms === undefined) {
    return null;
  }
  if (ms < 1_000) {
    return `${ms}ms`;
  }
  if (ms < 60_000) {
    const secs = ms / 1_000;
    return `${secs >= 10 ? Math.round(secs) : secs.toFixed(1)}s`;
  }
  const mins = Math.floor(ms / 60_000);
  const secs = Math.round((ms % 60_000) / 1_000);
  return `${mins}m ${secs}s`;
}

function formatSessionDuration(startedAt: string, finishedAt: string | null) {
  if (!finishedAt) {
    return "In progress";
  }
  const ms = Math.max(0, new Date(finishedAt).getTime() - new Date(startedAt).getTime());
  return formatCompactDuration(ms) ?? "0ms";
}

function formatClockTime(iso: string) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function extractCommandExitCode(output: string): number | null {
  const match = /^exit_code:\s*(-?\d+)/.exec(output);
  if (!match) {
    return null;
  }
  return Number.parseInt(match[1], 10);
}

function stripExitCodeLine(output: string): string {
  return output.replace(/^exit_code:\s*-?\d+\s*\n?/, "").trim();
}

function summarizeToolTarget(payload: ToolCallEventPayload): string {
  const args = payload.parsedArgs;
  if (!args) {
    return "";
  }
  if (payload.name === "read_file" && typeof args.path === "string") {
    const start = typeof args.start_line === "number" ? args.start_line : null;
    const end = typeof args.end_line === "number" ? args.end_line : null;
    if (start !== null && end !== null) {
      return `${args.path}:${start}-${end}`;
    }
    if (start !== null) {
      return `${args.path}:${start}`;
    }
    return args.path;
  }
  if (typeof args.path === "string") {
    return args.path;
  }
  if (typeof args.command === "string") {
    return args.command.replace(/\s+/g, " ").trim();
  }
  if (typeof args.pattern === "string") {
    const dir = typeof args.path === "string" ? ` · ${args.path}` : "";
    return `${args.pattern}${dir}`;
  }
  if (typeof args.dir === "string") {
    return args.dir;
  }
  if (payload.name === "finish") {
    return "Propose commit";
  }
  if (typeof args.reason === "string") {
    return args.reason;
  }
  return "";
}

type StepGroup = {
  step: number;
  assistant: (SerializedSessionEvent & { payload: AssistantEventPayload }) | null;
  events: SerializedSessionEvent[];
};

function deriveStepTitle(group: StepGroup): string {
  const toolEvents = group.events.filter((e) => e.type === AgentSessionEventType.TOOL_CALL);
  const payloads = toolEvents.map((e) => e.payload as ToolCallEventPayload);

  if (payloads.some((p) => p.name === "finish" && p.resultKind !== "finish")) {
    return "Completion rejected";
  }
  if (payloads.some((p) => p.name === "fail")) {
    return "Reported failure";
  }
  if (payloads.some((p) => p.name === "finish" && p.resultKind === "finish")) {
    return "Publish the result";
  }

  const editPaths = payloads
    .filter((p) => p.name === "edit_file" || p.name === "write_file")
    .map((p) => (typeof p.parsedArgs?.path === "string" ? p.parsedArgs.path : null))
    .filter((p): p is string => Boolean(p));
  if (editPaths.length === 1) {
    const base = editPaths[0].split("/").pop() ?? editPaths[0];
    return `Edit ${base}`;
  }
  if (editPaths.length > 1) {
    const unique = new Set(editPaths).size;
    return `Edit ${unique} file${unique === 1 ? "" : "s"}`;
  }

  const runCommands = payloads.filter((p) => p.name === "run_command");
  if (runCommands.length > 0) {
    const cmd =
      typeof runCommands[0].parsedArgs?.command === "string"
        ? runCommands[0].parsedArgs.command.trim()
        : "";
    if (cmd) {
      return `Run ${cmd.length > 44 ? `${cmd.slice(0, 44)}…` : cmd}`;
    }
    return "Run validation command";
  }

  if (
    payloads.some(
      (p) => p.name === "read_file" || p.name === "search_files" || p.name === "list_files",
    )
  ) {
    return "Inspect repository files";
  }

  const commentary = group.assistant?.payload.content?.trim();
  if (commentary) {
    const firstSentence = commentary.split(/[.\n]/)[0]?.trim() ?? "";
    if (firstSentence.length > 0) {
      return firstSentence.length > 56 ? `${firstSentence.slice(0, 56)}…` : firstSentence;
    }
  }

  return "Agent turn";
}

// ─── Unified Diff Parser ───────────────────────────────────────────────────

type DiffLine = {
  kind: "context" | "add" | "del" | "meta";
  oldNum: number | null;
  newNum: number | null;
  text: string;
};

type DiffHunk = {
  header: string;
  lines: DiffLine[];
};

type ParsedDiffFile = {
  path: string;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
};

function parseUnifiedDiff(patch: string): {
  files: ParsedDiffFile[];
  totalAdditions: number;
  totalDeletions: number;
} {
  const rawLines = patch.replace(/\r\n/g, "\n").split("\n");
  const files: ParsedDiffFile[] = [];
  let currentFile: ParsedDiffFile | null = null;
  let currentHunk: DiffHunk | null = null;
  let oldLine = 0;
  let newLine = 0;
  let totalAdditions = 0;
  let totalDeletions = 0;

  for (const line of rawLines) {
    if (line.startsWith("diff --git ")) {
      const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
      currentFile = {
        path: match ? match[2] : line.slice("diff --git ".length),
        additions: 0,
        deletions: 0,
        hunks: [],
      };
      files.push(currentFile);
      currentHunk = null;
      continue;
    }

    if (line.startsWith("--- ")) {
      continue;
    }

    if (line.startsWith("+++ ")) {
      const target = line.slice(4).trim();
      const cleaned = target.startsWith("b/") ? target.slice(2) : target;
      if (!currentFile) {
        currentFile = {
          path: cleaned === "/dev/null" ? "deleted file" : cleaned,
          additions: 0,
          deletions: 0,
          hunks: [],
        };
        files.push(currentFile);
      } else if (cleaned && cleaned !== "/dev/null") {
        currentFile.path = cleaned;
      }
      continue;
    }

    if (
      line.startsWith("index ") ||
      line.startsWith("new file mode") ||
      line.startsWith("deleted file mode") ||
      line.startsWith("old mode") ||
      line.startsWith("new mode") ||
      line.startsWith("similarity index") ||
      line.startsWith("rename from") ||
      line.startsWith("rename to")
    ) {
      continue;
    }

    if (line.startsWith("@@")) {
      const hunkMatch = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (hunkMatch) {
        oldLine = Number.parseInt(hunkMatch[1], 10);
        newLine = Number.parseInt(hunkMatch[2], 10);
      }
      if (!currentFile) {
        currentFile = { path: "patch", additions: 0, deletions: 0, hunks: [] };
        files.push(currentFile);
      }
      currentHunk = { header: line, lines: [] };
      currentFile.hunks.push(currentHunk);
      continue;
    }

    if (!currentHunk || !currentFile) {
      continue;
    }

    if (line.startsWith("+")) {
      currentHunk.lines.push({
        kind: "add",
        oldNum: null,
        newNum: newLine,
        text: line.slice(1),
      });
      newLine += 1;
      currentFile.additions += 1;
      totalAdditions += 1;
    } else if (line.startsWith("-")) {
      currentHunk.lines.push({
        kind: "del",
        oldNum: oldLine,
        newNum: null,
        text: line.slice(1),
      });
      oldLine += 1;
      currentFile.deletions += 1;
      totalDeletions += 1;
    } else if (line.startsWith("\\")) {
      currentHunk.lines.push({
        kind: "meta",
        oldNum: null,
        newNum: null,
        text: line,
      });
    } else if (line.startsWith(" ")) {
      currentHunk.lines.push({
        kind: "context",
        oldNum: oldLine,
        newNum: newLine,
        text: line.slice(1),
      });
      oldLine += 1;
      newLine += 1;
    }
  }

  return { files, totalAdditions, totalDeletions };
}

export function SessionViewer({ sessionId }: { sessionId: string }) {
  const [data, setData] = useState<SerializedAgentSessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [subTab, setSubTab] = useState<RunSubTab>("diff");
  const [collapsedSteps, setCollapsedSteps] = useState<Record<number, boolean>>({});
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/sessions/${sessionId}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error || `Failed to load session (${res.status})`);
        }
        const json = (await res.json()) as SerializedAgentSessionDetail;
        if (active) {
          setData(json);
          setSubTab(json.diffPatch ? "diff" : "trace");
          // Expand edit_file, finish, fail, and failing tool calls by default for fast scanning.
          const defaults: Record<string, boolean> = {};
          for (const ev of json.events) {
            if (ev.type === AgentSessionEventType.TOOL_CALL) {
              const p = ev.payload as ToolCallEventPayload;
              if (p.name === "edit_file" || p.name === "finish" || p.name === "fail" || p.isError) {
                defaults[ev.id] = true;
              }
            }
          }
          setExpandedTools(defaults);
          setCollapsedSteps({});
        }
      } catch (err) {
        if (active && !(err instanceof DOMException && err.name === "AbortError")) {
          setError(err instanceof Error ? err.message : "Failed to load session");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [sessionId, reloadNonce]);

  const { promptEvent, stepGroups, totalToolCalls } = useMemo(() => {
    if (!data) {
      return { promptEvent: null, stepGroups: [] as StepGroup[], totalToolCalls: 0 };
    }
    let prompt: (SerializedSessionEvent & { payload: PromptEventPayload }) | null = null;
    const byStep = new Map<number, StepGroup>();
    let toolCount = 0;

    for (const ev of data.events) {
      if (ev.type === AgentSessionEventType.PROMPT && ev.step === 0) {
        prompt = ev as SerializedSessionEvent & { payload: PromptEventPayload };
        continue;
      }
      if (ev.type === AgentSessionEventType.TOOL_CALL) {
        toolCount += 1;
      }
      let group = byStep.get(ev.step);
      if (!group) {
        group = { step: ev.step, assistant: null, events: [] };
        byStep.set(ev.step, group);
      }
      if (ev.type === AgentSessionEventType.ASSISTANT && !group.assistant) {
        group.assistant = ev as SerializedSessionEvent & { payload: AssistantEventPayload };
      } else {
        group.events.push(ev);
      }
    }

    const groups = [...byStep.values()].sort((a, b) => a.step - b.step);
    return { promptEvent: prompt, stepGroups: groups, totalToolCalls: toolCount };
  }, [data]);

  const parsedDiff = useMemo(() => {
    if (!data?.diffPatch) {
      return null;
    }
    return parseUnifiedDiff(data.diffPatch);
  }, [data]);

  async function copyText(key: string, text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(`Copied ${label}`);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2_000);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40 rounded-[6px]" />
        <Skeleton className="h-28 w-full rounded-[6px]" />
        <Skeleton className="h-56 w-full rounded-[6px]" />
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle />
        <AlertTitle>Could not load session</AlertTitle>
        <AlertDescription className="flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (!data) {
    return null;
  }

  const statusMeta = SESSION_STATUS_META[data.status];
  const hasDiff = Boolean(data.diffPatch);
  const isFailure =
    data.status === AgentSessionStatus.FAILED || data.status === AgentSessionStatus.MAX_STEPS;

  return (
    <div className="flex flex-col gap-4">
      {/* Run heading */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h3 className="text-[17px] leading-6 font-semibold text-[#18181B]">
            Run #{data.attempt}
          </h3>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-[5px] px-[7px] py-[3px] text-[11px] leading-4 font-semibold",
              statusMeta.badgeClass,
            )}
          >
            {data.status === AgentSessionStatus.RUNNING && (
              <Loader2 className="size-3 animate-spin" />
            )}
            {statusMeta.label}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          disabled={loading}
          className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-[#E4E4E7] bg-white px-2.5 text-[11px] font-semibold text-[#60606C] transition-colors hover:bg-[#FAFAFB] hover:text-[#18181B] disabled:opacity-50"
        >
          <RefreshCw className={cn("size-3", loading && "animate-spin")} />
          Refresh
        </button>
      </div>

      {/* Outcome summary banner */}
      {isFailure && (data.failureReason || data.summary) && (
        <div className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs leading-[18px] text-[#991B1B]">
          {data.failureReason ?? data.summary}
        </div>
      )}

      {!isFailure && data.summary && (
        <div className="rounded-[6px] border border-[#DCFCE7] bg-[#F0FDF4] px-3.5 py-2.5 text-xs leading-[18px] text-[#166534]">
          {data.summary}
        </div>
      )}

      {/* 2-row Run Telemetry card */}
      <div className="overflow-hidden rounded-[6px] border border-[#E4E4E7] bg-white">
        <dl className="grid grid-cols-2 gap-4 px-4 py-3 sm:grid-cols-4">
          <TelemetryItem label="Model">{data.model}</TelemetryItem>
          <TelemetryItem label="Duration">
            {formatSessionDuration(data.startedAt, data.finishedAt)}
          </TelemetryItem>
          <TelemetryItem label="Steps">{String(data.steps)}</TelemetryItem>
          <TelemetryItem label="Base commit">
            {data.baseCommitSha ? data.baseCommitSha.slice(0, 7) : "—"}
          </TelemetryItem>
        </dl>

        <div className="border-t border-[#E4E4E7]" />

        <dl className="grid grid-cols-2 gap-4 px-4 py-3 sm:grid-cols-5">
          <TelemetryItem label="Git branch" title={data.branchName ?? undefined}>
            {data.branchName ?? "—"}
          </TelemetryItem>
          <TelemetryItem label="Prompt">{data.promptTokens.toLocaleString()}</TelemetryItem>
          <TelemetryItem label="Cached">{data.cachedTokens.toLocaleString()}</TelemetryItem>
          <TelemetryItem label="Output">{data.completionTokens.toLocaleString()}</TelemetryItem>
          <TelemetryItem label="Reasoning">{data.reasoningTokens.toLocaleString()}</TelemetryItem>
        </dl>
      </div>

      {/* Tertiary sub-tabs: Final diff | Execution trace | Initial context */}
      <div className="border-b border-[#E4E4E7]">
        <div role="tablist" aria-label="Run inspection views" className="flex items-center gap-5">
          <SubTabButton
            active={subTab === "diff"}
            disabled={!hasDiff}
            onClick={() => {
              if (hasDiff) {
                setSubTab("diff");
              }
            }}
          >
            {hasDiff ? "Final diff" : "Final diff (none)"}
          </SubTabButton>
          <SubTabButton active={subTab === "trace"} onClick={() => setSubTab("trace")}>
            Execution trace
          </SubTabButton>
          <SubTabButton active={subTab === "context"} onClick={() => setSubTab("context")}>
            Initial context
          </SubTabButton>
        </div>
      </div>

      {/* Sub-tab 1: Final diff */}
      {subTab === "diff" && data.diffPatch && parsedDiff && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h4 className="text-[13px] leading-[18px] font-semibold text-[#18181B]">
                Unified diff
              </h4>
              {parsedDiff.files.length > 0 && (
                <span className="text-xs text-[#60606C]">
                  {parsedDiff.files.length} file{parsedDiff.files.length === 1 ? "" : "s"}
                </span>
              )}
              {parsedDiff.totalAdditions > 0 && (
                <span className="font-mono text-xs font-medium text-[#166534]">
                  +{parsedDiff.totalAdditions}
                </span>
              )}
              {parsedDiff.totalDeletions > 0 && (
                <span className="font-mono text-xs font-medium text-[#B91C1C]">
                  -{parsedDiff.totalDeletions}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => copyText("diff", data.diffPatch ?? "", "unified diff")}
              className="inline-flex h-7 items-center gap-1.5 rounded-[5px] border border-[#E4E4E7] bg-white px-2.5 text-[11px] font-semibold text-[#18181B] transition-colors hover:bg-[#FAFAFB]"
            >
              {copiedKey === "diff" ? (
                <>
                  <Check className="size-3 text-[#166534]" strokeWidth={2.2} />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-3 text-[#60606C]" strokeWidth={1.8} />
                  Copy diff
                </>
              )}
            </button>
          </div>

          {parsedDiff.files.length > 0 ? (
            <div className="flex flex-col gap-3">
              {parsedDiff.files.map((file) => (
                <div
                  key={file.path}
                  className="overflow-hidden rounded-[6px] border border-[#E4E4E7] bg-white"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-xs font-semibold text-[#18181B]">
                      <FileCode2 className="size-3.5 shrink-0 text-[#60606C]" strokeWidth={1.6} />
                      <span className="truncate">{file.path}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 font-mono text-[11px] font-medium">
                      {file.additions > 0 && (
                        <span className="text-[#166534]">+{file.additions}</span>
                      )}
                      {file.deletions > 0 && (
                        <span className="text-[#B91C1C]">-{file.deletions}</span>
                      )}
                    </span>
                  </div>

                  <div className="overflow-x-auto font-mono text-[11.5px] leading-[20px]">
                    {file.hunks.map((hunk, hIdx) => (
                      <div key={hIdx}>
                        <div className="bg-[#EEF2FF] px-3 py-1 text-[11px] text-[#4338CA]">
                          {hunk.header}
                        </div>
                        {hunk.lines.map((line, lIdx) => {
                          const rowBg =
                            line.kind === "add"
                              ? "bg-[#ECFDF3] text-[#166534]"
                              : line.kind === "del"
                                ? "bg-[#FEF2F2] text-[#B91C1C]"
                                : line.kind === "meta"
                                  ? "bg-[#FAFAFB] text-[#60606C]"
                                  : "bg-white text-[#18181B]";
                          const sign = line.kind === "add" ? "+" : line.kind === "del" ? "-" : " ";
                          return (
                            <div key={lIdx} className={cn("flex min-w-max", rowBg)}>
                              <span className="w-9 shrink-0 pr-2 text-right text-[11px] text-[#60606C] select-none tabular-nums">
                                {line.oldNum ?? ""}
                              </span>
                              <span className="w-9 shrink-0 pr-2 text-right text-[11px] text-[#60606C] select-none tabular-nums">
                                {line.newNum ?? ""}
                              </span>
                              <span className="w-5 shrink-0 text-center select-none">{sign}</span>
                              <span className="flex-1 pr-4 whitespace-pre">{line.text || " "}</span>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <pre className="max-h-[480px] overflow-auto rounded-[6px] border border-[#E4E4E7] bg-[#F5F5F7] p-3 font-mono text-[11px] leading-[17px] text-[#18181B]">
              {data.diffPatch}
            </pre>
          )}
        </div>
      )}

      {/* Sub-tab 2: Execution trace */}
      {subTab === "trace" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[13px] leading-[18px] font-semibold text-[#18181B]">
              Execution trace
            </h4>
            <span className="text-[11px] leading-4 text-[#60606C]">
              {stepGroups.length} model turn{stepGroups.length === 1 ? "" : "s"} · {totalToolCalls}{" "}
              tool call{totalToolCalls === 1 ? "" : "s"}
            </span>
          </div>

          {stepGroups.length === 0 ? (
            <p className="rounded-[6px] border border-dashed border-[#E4E4E7] p-4 text-xs text-[#60606C]">
              No execution steps recorded yet.
            </p>
          ) : (
            <ol className="flex flex-col gap-3">
              {stepGroups.map((group) => (
                <StepCard
                  key={group.step}
                  group={group}
                  collapsed={Boolean(collapsedSteps[group.step])}
                  onToggleStep={() => {
                    setCollapsedSteps((prev) => ({
                      ...prev,
                      [group.step]: !prev[group.step],
                    }));
                  }}
                  expandedTools={expandedTools}
                  onToggleTool={(id) => {
                    setExpandedTools((prev) => ({ ...prev, [id]: !prev[id] }));
                  }}
                />
              ))}
            </ol>
          )}
        </div>
      )}

      {/* Sub-tab 3: Initial context */}
      {subTab === "context" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[13px] leading-[18px] font-semibold text-[#18181B]">
              Prompts sent to the model
            </h4>
            <span className="inline-flex h-6 items-center rounded-[5px] bg-[#F1F1F4] px-2 text-[11px] leading-4 font-semibold text-[#60606C]">
              Snapshot at run start
            </span>
          </div>

          {promptEvent ? (
            <div className="flex flex-col gap-3">
              <PromptCard
                title="System prompt"
                copyLabel="Copy system prompt"
                copied={copiedKey === "system"}
                onCopy={() => copyText("system", promptEvent.payload.systemPrompt, "system prompt")}
                content={promptEvent.payload.systemPrompt}
              />
              <PromptCard
                title="User prompt"
                copyLabel="Copy user prompt"
                copied={copiedKey === "user"}
                onCopy={() => copyText("user", promptEvent.payload.userPrompt, "user prompt")}
                content={promptEvent.payload.userPrompt}
              />
            </div>
          ) : (
            <p className="rounded-[6px] border border-dashed border-[#E4E4E7] p-4 text-xs text-[#60606C]">
              Initial prompt snapshot was not recorded for this run.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function TelemetryItem({
  label,
  title,
  children,
}: {
  label: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-[11px] leading-4 font-semibold text-[#60606C]">{label}</dt>
      <dd
        title={title}
        className="truncate font-mono text-xs leading-[17px] text-[#18181B] tabular-nums"
      >
        {children}
      </dd>
    </div>
  );
}

function SubTabButton({
  active,
  disabled = false,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "relative py-2.5 text-xs leading-[17px] font-semibold transition-colors focus-visible:outline-none",
        disabled
          ? "cursor-not-allowed text-[#A1A1AA]"
          : active
            ? "text-[#4338CA]"
            : "text-[#60606C] hover:text-[#18181B]",
      )}
    >
      {children}
      <span
        className={cn(
          "absolute right-0 bottom-0 left-0 h-[2px] transition-colors",
          active && !disabled ? "bg-[#4F46E5]" : "bg-transparent",
        )}
      />
    </button>
  );
}

function PromptCard({
  title,
  copyLabel,
  copied,
  onCopy,
  content,
}: {
  title: string;
  copyLabel: string;
  copied: boolean;
  onCopy: () => void;
  content: string;
}) {
  const [open, setOpen] = useState(true);

  return (
    <div className="overflow-hidden rounded-[6px] border border-[#E4E4E7] bg-white">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#18181B]"
        >
          {open ? (
            <ChevronDown className="size-3.5 text-[#60606C]" strokeWidth={1.8} />
          ) : (
            <ChevronRight className="size-3.5 text-[#60606C]" strokeWidth={1.8} />
          )}
          {title}
        </button>

        <button
          type="button"
          onClick={onCopy}
          className="inline-flex h-7 items-center gap-1.5 rounded-[5px] border border-[#E4E4E7] bg-white px-2.5 text-[11px] font-semibold text-[#18181B] transition-colors hover:bg-[#FAFAFB]"
        >
          {copied ? (
            <>
              <Check className="size-3 text-[#166534]" strokeWidth={2.2} />
              Copied
            </>
          ) : (
            <>
              <Copy className="size-3 text-[#60606C]" strokeWidth={1.8} />
              {copyLabel}
            </>
          )}
        </button>
      </div>

      {open && (
        <div className="border-t border-[#E4E4E7] px-3.5 py-3">
          <pre className="max-h-[420px] overflow-auto rounded-[6px] bg-[#F5F5F7] p-3 font-mono text-[11.5px] leading-[18px] whitespace-pre-wrap text-[#18181B]">
            {content}
          </pre>
        </div>
      )}
    </div>
  );
}

function StepCard({
  group,
  collapsed,
  onToggleStep,
  expandedTools,
  onToggleTool,
}: {
  group: StepGroup;
  collapsed: boolean;
  onToggleStep: () => void;
  expandedTools: Record<string, boolean>;
  onToggleTool: (id: string) => void;
}) {
  const assistant = group.assistant;
  const usage = assistant?.payload.usage ?? null;
  const toolEvents = group.events.filter((e) => e.type === AgentSessionEventType.TOOL_CALL);
  const otherEvents = group.events.filter((e) => e.type !== AgentSessionEventType.TOOL_CALL);

  const firstCreatedAt = assistant?.createdAt ?? group.events[0]?.createdAt ?? null;
  const stepMs =
    (assistant?.durationMs ?? 0) + group.events.reduce((sum, ev) => sum + (ev.durationMs ?? 0), 0);
  const title = deriveStepTitle(group);

  const metaParts: string[] = [];
  if (firstCreatedAt) {
    metaParts.push(formatClockTime(firstCreatedAt));
  }
  if (stepMs > 0) {
    const formatted = formatCompactDuration(stepMs);
    if (formatted) {
      metaParts.push(formatted);
    }
  }
  if (usage) {
    const tokenText =
      usage.reasoningTokens > 0
        ? `${usage.totalTokens.toLocaleString()} tokens / ${usage.reasoningTokens.toLocaleString()} reasoning`
        : `${usage.totalTokens.toLocaleString()} tokens`;
    metaParts.push(tokenText);
  }

  return (
    <li className="overflow-hidden rounded-[6px] border border-[#E4E4E7] bg-white">
      <button
        type="button"
        onClick={onToggleStep}
        className="flex w-full flex-wrap items-center justify-between gap-2 bg-[#F8F8FA] px-3.5 py-2.5 text-left transition-colors hover:bg-[#F3F3F6]"
      >
        <div className="flex min-w-0 items-center gap-2">
          {collapsed ? (
            <ChevronRight className="size-3.5 shrink-0 text-[#60606C]" strokeWidth={1.8} />
          ) : (
            <ChevronDown className="size-3.5 shrink-0 text-[#60606C]" strokeWidth={1.8} />
          )}
          <span className="shrink-0 font-mono text-xs font-semibold text-[#4338CA]">
            Step {group.step}
          </span>
          <span className="truncate text-xs font-semibold text-[#18181B]">{title}</span>
        </div>

        {metaParts.length > 0 && (
          <span className="font-mono text-[11px] text-[#60606C] tabular-nums">
            {metaParts.join(" · ")}
          </span>
        )}
      </button>

      {!collapsed && (
        <div className="flex flex-col gap-2.5 border-t border-[#E4E4E7] p-3.5">
          {assistant?.payload.content && (
            <div className="flex flex-col gap-1 rounded-[6px] border border-[#E4E2FC] bg-[#F4F3FF] px-3 py-2.5">
              <span className="text-[11px] leading-4 font-semibold text-[#4338CA]">
                Agent commentary
              </span>
              <p className="text-xs leading-[18px] whitespace-pre-wrap text-[#18181B]">
                {assistant.payload.content}
              </p>
            </div>
          )}

          {toolEvents.map((ev) => (
            <ToolCallCard
              key={ev.id}
              event={ev}
              payload={ev.payload as ToolCallEventPayload}
              expanded={Boolean(expandedTools[ev.id])}
              onToggle={() => onToggleTool(ev.id)}
            />
          ))}

          {otherEvents.map((ev) => {
            if (ev.type === AgentSessionEventType.NUDGE) {
              const p = ev.payload as NudgeEventPayload;
              return (
                <div
                  key={ev.id}
                  className="flex flex-col gap-0.5 rounded-[6px] border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#9A3412]"
                >
                  <span className="text-[11px] font-semibold">Harness nudge</span>
                  <p className="leading-[17px]">{p.message}</p>
                </div>
              );
            }
            if (ev.type === AgentSessionEventType.ERROR) {
              const p = ev.payload as ErrorEventPayload;
              return (
                <div
                  key={ev.id}
                  className="flex flex-col gap-0.5 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]"
                >
                  <span className="text-[11px] font-semibold">Runtime error</span>
                  <p className="leading-[17px]">{p.message}</p>
                </div>
              );
            }
            return null;
          })}
        </div>
      )}
    </li>
  );
}

function ToolCallCard({
  event,
  payload,
  expanded,
  onToggle,
}: {
  event: SerializedSessionEvent;
  payload: ToolCallEventPayload;
  expanded: boolean;
  onToggle: () => void;
}) {
  const finishRejected = payload.name === "finish" && payload.resultKind !== "finish";
  const isFailTool = payload.name === "fail";

  // Dedicated Figma red callout for rejected finish or explicit fail (frame 32:1946)
  if (finishRejected || isFailTool) {
    const durationText =
      event.durationMs !== null ? ` · ${formatDurationMs(event.durationMs)}` : "";
    const statusWord = finishRejected ? "Rejected" : "Failed";
    const proposedTitle =
      typeof payload.parsedArgs?.commit_title === "string"
        ? payload.parsedArgs.commit_title
        : payload.commitTitle;
    return (
      <div className="flex flex-col gap-1.5 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs">
        <span className="font-mono text-xs font-semibold text-[#B91C1C]">
          {payload.name} · {statusWord}
          {durationText}
        </span>
        {proposedTitle && (
          <p className="text-xs leading-[17px] text-[#991B1B]">
            Input: Proposed commit title &ldquo;{proposedTitle}&rdquo;.
          </p>
        )}
        <p className="text-xs leading-[17px] whitespace-pre-wrap text-[#991B1B]">
          Output: {payload.reason || payload.output}
        </p>
      </div>
    );
  }

  const target = summarizeToolTarget(payload);
  const exitCode = payload.name === "run_command" ? extractCommandExitCode(payload.output) : null;

  let pillLabel = "OK";
  let pillClass = "bg-[#ECFDF3] text-[#166534]";
  if (payload.resultKind === "finish") {
    pillLabel = "Accepted";
    pillClass = "bg-[#ECFDF3] text-[#166534]";
  } else if (exitCode !== null) {
    pillLabel = `Exit ${exitCode}`;
    pillClass = exitCode === 0 ? "bg-[#ECFDF3] text-[#166534]" : "bg-[#FEF2F2] text-[#B91C1C]";
  } else if (payload.isError) {
    pillLabel = "Error";
    pillClass = "bg-[#FEF2F2] text-[#B91C1C]";
  }

  return (
    <div className="overflow-hidden rounded-[6px] border border-[#E4E4E7] bg-white">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-[#FAFAFB]"
      >
        {expanded ? (
          <ChevronDown className="size-3.5 shrink-0 text-[#60606C]" strokeWidth={1.8} />
        ) : (
          <ChevronRight className="size-3.5 shrink-0 text-[#60606C]" strokeWidth={1.8} />
        )}
        <span className="shrink-0 font-mono text-xs font-semibold text-[#4338CA]">
          {payload.name}
        </span>
        {target && (
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-[#60606C]">{target}</span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center rounded-[4px] px-1.5 py-0.5 text-[10px] leading-[14px] font-semibold",
              pillClass,
            )}
          >
            {pillLabel}
          </span>
          {event.durationMs !== null && (
            <span className="font-mono text-[11px] text-[#60606C] tabular-nums">
              {formatDurationMs(event.durationMs)}
            </span>
          )}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-[#E4E4E7] bg-[#F5F5F7] px-3 py-2.5">
          <ToolCallBody payload={payload} exitCode={exitCode} />
        </div>
      )}
    </div>
  );
}

function ToolSectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-mono text-[10px] leading-[14px] font-semibold tracking-[0.06em] text-[#60606C] uppercase">
      {children}
    </p>
  );
}

function ToolCallBody({
  payload,
  exitCode,
}: {
  payload: ToolCallEventPayload;
  exitCode: number | null;
}) {
  const args = payload.parsedArgs;

  if (payload.name === "read_file" && args && typeof args.path === "string") {
    const start = typeof args.start_line === "number" ? args.start_line : null;
    const end = typeof args.end_line === "number" ? args.end_line : null;
    const rangeStr =
      start !== null && end !== null
        ? ` · lines: ${start}-${end}`
        : start !== null
          ? ` · from line ${start}`
          : "";
    return (
      <div className="space-y-2 font-mono text-[11.5px] leading-[17px] text-[#18181B]">
        <div className="space-y-0.5">
          <ToolSectionLabel>Input</ToolSectionLabel>
          <p className="text-[#18181B]">
            path: {args.path}
            {rangeStr}
          </p>
        </div>
        <div className="space-y-0.5">
          <ToolSectionLabel>Output</ToolSectionLabel>
          <pre className="max-h-72 overflow-auto whitespace-pre text-[#18181B]">
            {payload.output}
          </pre>
        </div>
      </div>
    );
  }

  if (
    payload.name === "edit_file" &&
    args &&
    typeof args.old_string === "string" &&
    typeof args.new_string === "string"
  ) {
    const oldLines = args.old_string.split("\n");
    const newLines = args.new_string.split("\n");
    return (
      <div className="space-y-2 font-mono text-[11.5px] leading-[17px]">
        <div className="space-y-1">
          <ToolSectionLabel>Input · Before → After</ToolSectionLabel>
          <div className="overflow-x-auto rounded-[5px] border border-[#E4E4E7] bg-white">
            {oldLines.map((line, i) => (
              <div
                key={`old-${i}`}
                className="bg-[#FEF2F2] px-2.5 py-0.5 whitespace-pre text-[#B91C1C]"
              >
                <span className="mr-2 inline-block select-none">-</span>
                {line}
              </div>
            ))}
            {newLines.map((line, i) => (
              <div
                key={`new-${i}`}
                className="bg-[#ECFDF3] px-2.5 py-0.5 whitespace-pre text-[#166534]"
              >
                <span className="mr-2 inline-block select-none">+</span>
                {line}
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-0.5">
          <ToolSectionLabel>Output</ToolSectionLabel>
          <p
            className={cn(
              "whitespace-pre-wrap",
              payload.isError ? "text-[#B91C1C]" : "text-[#18181B]",
            )}
          >
            {payload.output}
          </p>
        </div>
      </div>
    );
  }

  if (payload.name === "run_command") {
    const cleaned = stripExitCodeLine(payload.output);
    const label = exitCode !== null && exitCode !== 0 ? "Stderr / Output" : "Stdout / Stderr";
    return (
      <div className="space-y-2 font-mono text-[11.5px] leading-[17px]">
        {args && typeof args.command === "string" && (
          <div className="space-y-0.5">
            <ToolSectionLabel>Command</ToolSectionLabel>
            <p className="text-[#18181B]">{args.command}</p>
          </div>
        )}
        <div className="space-y-0.5">
          <ToolSectionLabel>{label}</ToolSectionLabel>
          <pre
            className={cn(
              "max-h-72 overflow-auto whitespace-pre-wrap",
              exitCode !== null && exitCode !== 0 ? "text-[#991B1B]" : "text-[#18181B]",
            )}
          >
            {cleaned || "No output."}
          </pre>
        </div>
      </div>
    );
  }

  if (payload.name === "finish") {
    return (
      <div className="space-y-2 font-mono text-[11.5px] leading-[17px] text-[#18181B]">
        {payload.commitTitle && (
          <div className="space-y-0.5">
            <ToolSectionLabel>Commit title</ToolSectionLabel>
            <p>{payload.commitTitle}</p>
          </div>
        )}
        {payload.commitBody && (
          <div className="space-y-0.5">
            <ToolSectionLabel>Commit body</ToolSectionLabel>
            <p className="whitespace-pre-wrap">{payload.commitBody}</p>
          </div>
        )}
        {payload.summary && (
          <div className="space-y-0.5">
            <ToolSectionLabel>Summary</ToolSectionLabel>
            <p className="whitespace-pre-wrap">{payload.summary}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2 font-mono text-[11.5px] leading-[17px] text-[#18181B]">
      {args && Object.keys(args).length > 0 && (
        <div className="space-y-0.5">
          <ToolSectionLabel>Input</ToolSectionLabel>
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-[#18181B]">
            {JSON.stringify(args, null, 2)}
          </pre>
        </div>
      )}
      <div className="space-y-0.5">
        <ToolSectionLabel>Output</ToolSectionLabel>
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-[#18181B]">
          {payload.output}
        </pre>
      </div>
    </div>
  );
}
