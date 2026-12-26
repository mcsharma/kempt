"use client";

import { useActionState, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Plus, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TaskType } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import {
  DAY_NAMES,
  daysFor,
  describeScheduleCompact,
  formatHour24,
  formatPathRules,
  FREQUENCIES,
  frequencyOf,
  MAX_CHANGE_REQUESTS_PER_RUN,
  parsePathRules,
  TASK_TYPES,
  taskTypeLabel,
  WEEK,
  type CampaignFormState,
  type CampaignFormValues,
  type Frequency,
} from "./campaign-config";

type Action = (prev: CampaignFormState, formData: FormData) => Promise<CampaignFormState>;
type ArchiveAction = () => Promise<{ error?: string } | void>;
type Option = { id: string; label: string };

const WEEKDAY_OPTIONS = WEEK.map((day) => ({ value: String(day), label: DAY_NAMES[day] }));

const HOURS = Array.from({ length: 24 }, (_, hour) => ({
  value: String(hour),
  label: formatHour24(hour),
}));

const TASK_TYPE_OPTIONS = TASK_TYPES.map((t) => ({ value: t.value, label: t.label }));

const inputClass =
  "h-[35px] rounded-[6px] border-[#E4E4E7] bg-white px-2.5 text-xs text-[#18181B] shadow-none placeholder:text-[#60606C] md:text-xs";

const pillActive =
  "border-[#C7C5FB] bg-[#EEEDFF] text-[#4338CA] hover:bg-[#EEEDFF] hover:text-[#4338CA]";
const pillInactive =
  "border-[#E4E4E7] bg-white text-[#60606C] hover:bg-[#FAFAFB] hover:text-[#18181B]";

// The browser's time zone, for new campaigns. Read with useSyncExternalStore so the
// server render ("UTC") and the browser's first render agree.
const noSubscribe = () => () => {};
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverTimeZone = () => "UTC";

export function CampaignForm({
  heading,
  repositoryLabel,
  action,
  archiveAction,
  initial,
  repositories,
  runbooks,
  submitLabel,
  warning,
  embedded = false,
}: {
  heading: string;
  /** Set when editing: the repository is fixed after creation and shown read-only. */
  repositoryLabel?: string;
  action: Action;
  /** Soft-delete (archive) action, rendered in the right-hand Campaign management card. */
  archiveAction?: ArchiveAction;
  initial: CampaignFormValues;
  repositories: Option[];
  runbooks: Option[];
  submitLabel: string;
  /** Shown in Repository access card (embedded) or top alert (standalone). */
  warning?: string | null;
  /** When true, renders the Configuration tab layout inside CampaignDetailTabs. */
  embedded?: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    async (prev: CampaignFormState, formData: FormData) => {
      const next = await action(prev, formData);
      if (next.savedAt) {
        toast.success("Campaign saved");
      }
      return next;
    },
    {},
  );
  const errors = state.fieldErrors ?? {};

  const [name, setName] = useState(initial.name);
  const [repositoryId, setRepositoryId] = useState(initial.repositoryId);
  const [runbookId, setRunbookId] = useState(initial.runbookId);
  const [pathRules, setPathRules] = useState(initial.pathRules);
  const [taskType, setTaskType] = useState(initial.taskType);
  const [lintRule, setLintRule] = useState(initial.lintRule);
  const [scheduleEnabled, setScheduleEnabled] = useState(
    initial.scheduleDays.length > 0 && initial.scheduleHour !== null,
  );
  const [frequency, setFrequency] = useState<Frequency>(frequencyOf(initial.scheduleDays));
  const [days, setDays] = useState(
    initial.scheduleDays.length > 0 ? initial.scheduleDays : daysFor("weekdays", []),
  );
  const [hour, setHour] = useState(String(initial.scheduleHour ?? 9));
  const [chosenTimeZone, setTimeZone] = useState(initial.timezone);
  const [changeRequestsPerRun, setChangeRequestsPerRun] = useState(
    String(initial.changeRequestsPerRun),
  );

  // Directory scope chip editor state
  const [addingRule, setAddingRule] = useState(false);
  const [newRuleKind, setNewRuleKind] = useState<"+" | "-">("+");
  const [newRulePath, setNewRulePath] = useState("");
  const [newRuleError, setNewRuleError] = useState<string | null>(null);

  const detectedTimeZone = useSyncExternalStore(noSubscribe, browserTimeZone, serverTimeZone);
  const timeZone = chosenTimeZone ?? detectedTimeZone;
  const [timeZones] = useState(() => {
    const zones = Intl.supportedValuesOf("timeZone");
    return zones.includes("UTC") ? zones : ["UTC", ...zones];
  });

  function changeFrequency(next: Frequency) {
    setFrequency(next);
    if (next === "weekly") {
      setDays(days.length === 1 ? days : [1]);
    } else if (next !== "custom") {
      setDays(daysFor(next, days));
    }
  }

  function toggleCustomDay(day: number) {
    const exists = days.includes(day);
    const next = exists ? days.filter((d) => d !== day) : [...days, day];
    setDays(daysFor("custom", next));
  }

  const parsedPaths = parsePathRules(pathRules);
  const includePaths = parsedPaths.ok ? parsedPaths.includePaths : [];
  const excludePaths = parsedPaths.ok ? parsedPaths.excludePaths : [];

  function removeRule(kind: "+" | "-", targetPath: string) {
    const nextInclude = kind === "+" ? includePaths.filter((p) => p !== targetPath) : includePaths;
    const nextExclude = kind === "-" ? excludePaths.filter((p) => p !== targetPath) : excludePaths;
    setPathRules(formatPathRules(nextInclude, nextExclude));
  }

  function commitNewRule() {
    const raw = newRulePath.trim();
    if (!raw) {
      setNewRuleError("Enter a directory path, e.g. src/lib");
      return;
    }
    const candidateLine = raw.startsWith("+") || raw.startsWith("-") ? raw : `${newRuleKind}${raw}`;
    const combined = pathRules.trim() ? `${pathRules.trim()}\n${candidateLine}` : candidateLine;
    const check = parsePathRules(combined);
    if (!check.ok) {
      setNewRuleError(check.error.replace(/^Line \d+:\s*/i, ""));
      return;
    }
    setPathRules(formatPathRules(check.includePaths, check.excludePaths));
    setNewRulePath("");
    setNewRuleError(null);
    setAddingRule(false);
  }

  const repositoryName = repositoryLabel ?? repositories.find((r) => r.id === repositoryId)?.label;
  const runbookLabel = runbooks.find((r) => r.id === runbookId)?.label;
  const compactSchedule = scheduleEnabled
    ? describeScheduleCompact(days, Number(hour), timeZone)
    : "Manual only";
  const scopeTokens = [...includePaths.map((p) => `+${p}`), ...excludePaths.map((p) => `-${p}`)];

  return (
    <form
      action={formAction}
      className={cn("flex w-full flex-col gap-4", !embedded && "mx-auto max-w-[1152px]")}
    >
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-[3px]">
            <h2 className="text-[19px] leading-[27px] font-semibold text-[#18181B]">
              Configuration
            </h2>
            <p className="text-[13px] leading-[19px] text-[#60606C]">
              Define what the agent fixes, where it works, and when it runs.
            </p>
          </div>
          <Button
            type="submit"
            disabled={pending}
            className="h-[35px] rounded-[6px] bg-[#4F46E5] px-3 text-xs font-semibold text-white hover:bg-[#4338CA]"
          >
            {pending ? "Saving…" : submitLabel}
          </Button>
        </div>
      ) : (
        <header className="flex flex-col gap-3 pb-1">
          <Link
            href="/campaigns"
            className="flex w-fit items-center gap-1.5 text-xs text-[#60606C] hover:text-[#18181B]"
          >
            <ArrowLeft className="size-3.5" />
            Campaigns
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <h1 className="text-[30px] leading-[42px] font-bold tracking-[-0.03em] text-[#18181B]">
                {heading}
              </h1>
              <p className="text-[13px] leading-[19px] text-[#60606C]">
                Define what the agent fixes, where it works, and when it runs.
              </p>
            </div>
            <Button
              type="submit"
              disabled={pending}
              className="h-[35px] rounded-[6px] bg-[#4F46E5] px-3.5 text-xs font-semibold text-white hover:bg-[#4338CA]"
            >
              {pending ? "Saving…" : submitLabel}
            </Button>
          </div>
        </header>
      )}

      {!embedded && warning && (
        <Alert className="border-amber-200 bg-amber-50 text-amber-900">
          <TriangleAlert />
          <AlertTitle>This campaign can&apos;t run</AlertTitle>
          <AlertDescription className="text-amber-800">
            {warning} Restore access on GitHub, then refresh{" "}
            <Link href="/repositories" className="underline underline-offset-2">
              Repositories
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}

      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_322px]">
        {/* Left column: configuration cards */}
        <div className="flex flex-col gap-3">
          {/* 1. Identity & connections */}
          <ConfigCard
            title="Identity & connections"
            description={
              repositoryLabel
                ? "The repository is fixed after campaign creation."
                : "Choose the repository and runbook this campaign uses."
            }
          >
            <FormField label="Campaign name" htmlFor="name" error={errors.name}>
              <Input
                id="name"
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Fix lint nits in just-filters"
                className={inputClass}
                aria-invalid={Boolean(errors.name)}
              />
            </FormField>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <FormField label="GitHub repository" error={errors.repositoryId}>
                {repositoryLabel ? (
                  <>
                    <input type="hidden" name="repositoryId" value={repositoryId ?? ""} />
                    <div className="flex h-[35px] items-center justify-between gap-2 rounded-[6px] border border-[#E4E4E7] bg-[#F6F6F7] px-2.5">
                      <span className="truncate font-mono text-xs text-[#60606C]">
                        {repositoryLabel}
                      </span>
                      <span className="shrink-0 text-[11px] font-semibold text-[#60606C]">
                        Read only
                      </span>
                    </div>
                  </>
                ) : (
                  <Select
                    name="repositoryId"
                    value={repositoryId}
                    onValueChange={setRepositoryId}
                    items={repositories.map((r) => ({ value: r.id, label: r.label }))}
                  >
                    <SelectTrigger
                      aria-label="GitHub repository"
                      aria-invalid={Boolean(errors.repositoryId)}
                      className={cn(inputClass, "w-full font-mono")}
                    >
                      <SelectValue placeholder="Choose a repository" />
                    </SelectTrigger>
                    <SelectContent>
                      {repositories.map((r) => (
                        <SelectItem key={r.id} value={r.id} className="font-mono text-xs">
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>

              <FormField label="Markdown runbook" error={errors.runbookId}>
                <Select
                  name="runbookId"
                  value={runbookId}
                  onValueChange={setRunbookId}
                  items={runbooks.map((r) => ({ value: r.id, label: r.label }))}
                >
                  <SelectTrigger
                    aria-label="Markdown runbook"
                    aria-invalid={Boolean(errors.runbookId)}
                    className={cn(inputClass, "w-full font-mono")}
                  >
                    <SelectValue placeholder="Choose a runbook" />
                  </SelectTrigger>
                  <SelectContent>
                    {runbooks.map((r) => (
                      <SelectItem key={r.id} value={r.id} className="font-mono text-xs">
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </div>
          </ConfigCard>

          {/* 2. Directory scope */}
          <ConfigCard
            title="Directory scope"
            description="Optional. Include or exclude folders relative to the repository root."
          >
            <input type="hidden" name="pathRules" value={pathRules} />

            <div className="flex flex-wrap items-center gap-2">
              {includePaths.map((dir) => (
                <span
                  key={`inc:${dir}`}
                  className="inline-flex h-[31px] items-center gap-2 rounded-[5px] bg-[#ECFDF3] px-2 font-mono text-xs text-[#166534]"
                >
                  <span>+{dir}</span>
                  <button
                    type="button"
                    onClick={() => removeRule("+", dir)}
                    aria-label={`Remove include rule ${dir}`}
                    className="inline-flex size-4 items-center justify-center rounded hover:bg-[#DCFCE7]"
                  >
                    <X className="size-3" strokeWidth={2.25} />
                  </button>
                </span>
              ))}

              {excludePaths.map((dir) => (
                <span
                  key={`exc:${dir}`}
                  className="inline-flex h-[31px] items-center gap-2 rounded-[5px] bg-[#FEF2F2] px-2 font-mono text-xs text-[#991B1B]"
                >
                  <span>-{dir}</span>
                  <button
                    type="button"
                    onClick={() => removeRule("-", dir)}
                    aria-label={`Remove exclude rule ${dir}`}
                    className="inline-flex size-4 items-center justify-center rounded hover:bg-[#FEE2E2]"
                  >
                    <X className="size-3" strokeWidth={2.25} />
                  </button>
                </span>
              ))}

              {!addingRule && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingRule(true);
                      setNewRuleError(null);
                    }}
                    className="inline-flex h-[35px] items-center gap-1 rounded-[6px] border border-[#E4E4E7] bg-white px-3 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#FAFAFB]"
                  >
                    <Plus className="size-3.5" strokeWidth={2} />
                    Add rule
                  </button>
                  {includePaths.length === 0 && excludePaths.length === 0 && (
                    <span className="text-xs text-[#60606C]">Whole repository</span>
                  )}
                </>
              )}
            </div>

            {addingRule && (
              <div className="flex flex-col gap-1.5 rounded-[6px] border border-[#E4E4E7] bg-[#FAFAFB] p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex overflow-hidden rounded-[6px] border border-[#E4E4E7] bg-white">
                    <button
                      type="button"
                      onClick={() => setNewRuleKind("+")}
                      className={cn(
                        "h-[31px] px-2.5 text-[11px] font-semibold transition-colors",
                        newRuleKind === "+"
                          ? "bg-[#ECFDF3] text-[#166534]"
                          : "text-[#60606C] hover:text-[#18181B]",
                      )}
                    >
                      + Include
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewRuleKind("-")}
                      className={cn(
                        "h-[31px] border-l border-[#E4E4E7] px-2.5 text-[11px] font-semibold transition-colors",
                        newRuleKind === "-"
                          ? "bg-[#FEF2F2] text-[#991B1B]"
                          : "text-[#60606C] hover:text-[#18181B]",
                      )}
                    >
                      - Exclude
                    </button>
                  </div>
                  <Input
                    value={newRulePath}
                    onChange={(e) => {
                      setNewRulePath(e.target.value);
                      if (newRuleError) {
                        setNewRuleError(null);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitNewRule();
                      } else if (e.key === "Escape") {
                        setAddingRule(false);
                        setNewRuleError(null);
                      }
                    }}
                    placeholder="src/lib"
                    spellCheck={false}
                    autoFocus
                    className={cn(inputClass, "h-[33px] min-w-[180px] flex-1 font-mono")}
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={commitNewRule}
                    className="h-[33px] rounded-[6px] bg-[#4F46E5] px-3 text-xs font-semibold text-white hover:bg-[#4338CA]"
                  >
                    Add
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAddingRule(false);
                      setNewRulePath("");
                      setNewRuleError(null);
                    }}
                    className="h-[33px] rounded-[6px] border-[#E4E4E7] bg-white px-2.5 text-xs font-semibold text-[#60606C]"
                  >
                    Cancel
                  </Button>
                </div>
                {newRuleError && <p className="text-xs text-[#B91C1C]">{newRuleError}</p>}
              </div>
            )}

            {errors.pathRules && <p className="text-xs text-[#B91C1C]">{errors.pathRules}</p>}
          </ConfigCard>

          {/* 3. Task definition */}
          <ConfigCard
            title="Task definition"
            description="Choose the kind of work and the rules to target."
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <FormField label="Task type" error={errors.taskType}>
                <Select
                  name="taskType"
                  value={taskType}
                  onValueChange={(value) => setTaskType(value as TaskType)}
                  items={TASK_TYPE_OPTIONS}
                >
                  <SelectTrigger
                    aria-label="Task type"
                    aria-invalid={Boolean(errors.taskType)}
                    className={cn(inputClass, "w-full")}
                  >
                    <SelectValue placeholder="Choose a task type" />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value} className="text-xs">
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              {taskType === TaskType.LINT_FIX && (
                <FormField label="Lint rule ID" htmlFor="lintRule" error={errors.lintRule}>
                  <Input
                    id="lintRule"
                    name="lintRule"
                    value={lintRule}
                    onChange={(e) => setLintRule(e.target.value)}
                    placeholder="no-console"
                    spellCheck={false}
                    className={cn(inputClass, "font-mono")}
                    aria-invalid={Boolean(errors.lintRule)}
                  />
                </FormField>
              )}
            </div>
          </ConfigCard>

          {/* 4. Schedule */}
          <ConfigCard
            title="Schedule"
            description="Run on demand or let Kempt start a run on a recurring schedule."
          >
            <input
              type="hidden"
              name="scheduleEnabled"
              value={scheduleEnabled ? "true" : "false"}
            />

            {/* Manual only / Scheduled mode pills */}
            <div className="flex items-center gap-1.5" role="group" aria-label="Schedule mode">
              <button
                type="button"
                aria-pressed={!scheduleEnabled}
                onClick={() => setScheduleEnabled(false)}
                className={cn(
                  "h-[30px] rounded-[6px] border px-[9px] text-[11px] leading-4 font-semibold transition-colors",
                  !scheduleEnabled ? pillActive : pillInactive,
                )}
              >
                Manual only
              </button>
              <button
                type="button"
                aria-pressed={scheduleEnabled}
                onClick={() => setScheduleEnabled(true)}
                className={cn(
                  "h-[30px] rounded-[6px] border px-[9px] text-[11px] leading-4 font-semibold transition-colors",
                  scheduleEnabled ? pillActive : pillInactive,
                )}
              >
                Scheduled
              </button>
            </div>

            {scheduleEnabled ? (
              <>
                <FormField label="Repeat" error={errors.scheduleDays}>
                  <div
                    className="flex flex-wrap items-center gap-1.5"
                    role="group"
                    aria-label="Repeat"
                  >
                    {FREQUENCIES.map((f) => {
                      const active = frequency === f.value;
                      return (
                        <button
                          key={f.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => changeFrequency(f.value)}
                          className={cn(
                            "h-[30px] rounded-[6px] border px-[9px] text-[11px] leading-4 font-semibold transition-colors",
                            active ? pillActive : pillInactive,
                          )}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </FormField>

                {frequency === "weekly" && (
                  <FormField label="Day of week" error={errors.scheduleDays}>
                    <Select
                      value={String(days[0] ?? 1)}
                      onValueChange={(value) => {
                        if (value !== null) {
                          setDays([Number(value)]);
                        }
                      }}
                      items={WEEKDAY_OPTIONS}
                    >
                      <SelectTrigger aria-label="Day of week" className={cn(inputClass, "w-44")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WEEKDAY_OPTIONS.map((d) => (
                          <SelectItem key={d.value} value={d.value} className="text-xs">
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                )}

                {frequency === "custom" && (
                  <FormField label="Days of week" error={errors.scheduleDays}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {WEEK.map((day) => {
                        const active = days.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            aria-pressed={active}
                            aria-label={DAY_NAMES[day]}
                            onClick={() => toggleCustomDay(day)}
                            className={cn(
                              "h-[30px] w-11 rounded-[6px] border text-[11px] leading-4 font-semibold transition-colors",
                              active ? pillActive : pillInactive,
                            )}
                          >
                            {DAY_NAMES[day].slice(0, 3)}
                          </button>
                        );
                      })}
                    </div>
                  </FormField>
                )}

                {days.map((day) => (
                  <input key={day} type="hidden" name="scheduleDays" value={day} />
                ))}

                <div className="grid items-start gap-2.5 sm:grid-cols-3">
                  <FormField label="Hour of day" error={errors.scheduleHour}>
                    <Select
                      name="scheduleHour"
                      value={hour}
                      onValueChange={(value) => {
                        if (value !== null) {
                          setHour(value);
                        }
                      }}
                      items={HOURS}
                    >
                      <SelectTrigger
                        aria-label="Hour of day"
                        className={cn(inputClass, "w-full font-mono")}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {HOURS.map((h) => (
                          <SelectItem key={h.value} value={h.value} className="font-mono text-xs">
                            {h.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField label="IANA time zone" error={errors.timezone}>
                    <Select
                      name="timezone"
                      value={timeZone}
                      onValueChange={(value) => {
                        if (value !== null) {
                          setTimeZone(value);
                        }
                      }}
                    >
                      <SelectTrigger
                        aria-label="IANA time zone"
                        className={cn(inputClass, "w-full font-mono")}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {timeZones.map((zone) => (
                          <SelectItem key={zone} value={zone} className="font-mono text-xs">
                            {zone}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField
                    label="Max PRs per run"
                    htmlFor="changeRequestsPerRun"
                    error={errors.changeRequestsPerRun}
                    hint={`Allowed: 1–${MAX_CHANGE_REQUESTS_PER_RUN}`}
                  >
                    <Input
                      id="changeRequestsPerRun"
                      name="changeRequestsPerRun"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_CHANGE_REQUESTS_PER_RUN}
                      value={changeRequestsPerRun}
                      onChange={(e) => setChangeRequestsPerRun(e.target.value)}
                      className={cn(inputClass, "font-mono")}
                      aria-invalid={Boolean(errors.changeRequestsPerRun)}
                    />
                  </FormField>
                </div>
              </>
            ) : (
              <div className="max-w-[218px]">
                <FormField
                  label="Max PRs per run"
                  htmlFor="changeRequestsPerRun"
                  error={errors.changeRequestsPerRun}
                  hint={`Allowed: 1–${MAX_CHANGE_REQUESTS_PER_RUN}`}
                >
                  <Input
                    id="changeRequestsPerRun"
                    name="changeRequestsPerRun"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_CHANGE_REQUESTS_PER_RUN}
                    value={changeRequestsPerRun}
                    onChange={(e) => setChangeRequestsPerRun(e.target.value)}
                    className={cn(inputClass, "font-mono")}
                    aria-invalid={Boolean(errors.changeRequestsPerRun)}
                  />
                </FormField>
              </div>
            )}
          </ConfigCard>
        </div>

        {/* Right column: live summary + repository access + management */}
        <aside className="flex flex-col gap-3 lg:sticky lg:top-4">
          <div className="rounded-[6px] border border-[#E4E4E7] bg-white px-[18px] py-4">
            <div className="space-y-[3px] pb-3">
              <h3 className="text-[15px] leading-[21px] font-semibold text-[#18181B]">
                Campaign summary
              </h3>
              <p className="text-xs leading-[17px] text-[#60606C]">
                Updates as you edit the configuration.
              </p>
            </div>

            <div className="divide-y divide-[#E4E4E7] border-t border-[#E4E4E7]">
              <SummaryRow label="Repository" mono>
                {repositoryName}
              </SummaryRow>
              {runbookLabel && (
                <SummaryRow label="Runbook" mono>
                  {runbookLabel}
                </SummaryRow>
              )}
              <SummaryRow label="Task" semibold>
                {taskType ? taskTypeLabel(taskType) : null}
              </SummaryRow>
              {taskType === TaskType.LINT_FIX && (
                <SummaryRow label="Lint rule" mono>
                  {lintRule.trim() || null}
                </SummaryRow>
              )}
              <SummaryRow label="Directory scope" mono={scopeTokens.length > 0}>
                {!parsedPaths.ok
                  ? "Check directory rules"
                  : scopeTokens.length > 0
                    ? scopeTokens.join("  ")
                    : "Whole repository"}
              </SummaryRow>
              <SummaryRow label="Schedule" semibold>
                {compactSchedule}
              </SummaryRow>
              <SummaryRow label="Batch limit" semibold>
                {Number(changeRequestsPerRun) > 0
                  ? `Up to ${changeRequestsPerRun} pull request${changeRequestsPerRun === "1" ? "" : "s"} per run`
                  : null}
              </SummaryRow>
            </div>
          </div>

          {embedded && (
            <div className="flex flex-col gap-3 rounded-[6px] border border-[#E4E4E7] bg-white px-[18px] py-4">
              <div className="space-y-[3px]">
                <h3 className="text-[15px] leading-[21px] font-semibold text-[#18181B]">
                  Repository access
                </h3>
                {warning ? (
                  <p className="text-xs leading-[17px] text-[#991B1B]">
                    {warning}{" "}
                    <Link href="/repositories" className="underline underline-offset-2">
                      Manage repositories
                    </Link>
                  </p>
                ) : (
                  <p className="text-xs leading-[17px] text-[#60606C]">
                    Kempt can read this repository and open pull requests.
                  </p>
                )}
              </div>
              <div>
                {warning ? (
                  <span className="inline-flex items-center rounded-[5px] bg-[#FEF2F2] px-[7px] py-1 text-[11px] leading-4 font-semibold text-[#991B1B]">
                    Access issue
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-[5px] bg-[#ECFDF3] px-[7px] py-1 text-[11px] leading-4 font-semibold text-[#166534]">
                    Connected
                  </span>
                )}
              </div>
            </div>
          )}

          {embedded && archiveAction && (
            <div className="flex flex-col gap-3 rounded-[6px] border border-[#E4E4E7] bg-white px-[18px] py-4">
              <div className="space-y-[3px]">
                <h3 className="text-[15px] leading-[21px] font-semibold text-[#18181B]">
                  Campaign management
                </h3>
                <p className="text-xs leading-[17px] text-[#60606C]">
                  Archive to stop future runs while keeping change request and run history.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <ArchiveCampaignButton title={name || heading} action={archiveAction} />
              </div>
            </div>
          )}
        </aside>
      </div>
    </form>
  );
}

function ConfigCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-[6px] border border-[#E4E4E7] bg-white px-[18px] py-4">
      <div className="space-y-[3px]">
        <h3 className="text-[15px] leading-[21px] font-semibold text-[#18181B]">{title}</h3>
        <p className="text-xs leading-[17px] text-[#60606C]">{description}</p>
      </div>
      {children}
    </section>
  );
}

function FormField({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-[5px]">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-xs leading-[17px] font-semibold text-[#18181B]">
          {label}
        </label>
      ) : (
        <span className="text-xs leading-[17px] font-semibold text-[#18181B]">{label}</span>
      )}
      {children}
      {hint && !error && <p className="text-[11px] leading-4 text-[#60606C]">{hint}</p>}
      {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
    </div>
  );
}

function SummaryRow({
  label,
  mono,
  semibold,
  children,
}: {
  label: string;
  mono?: boolean;
  semibold?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-[3px] py-3 first:pt-3 last:pb-0">
      <span className="text-[11px] leading-4 font-semibold text-[#60606C]">{label}</span>
      <span
        className={cn(
          "text-xs leading-[17px] break-words text-[#18181B]",
          mono && "font-mono",
          semibold && "font-semibold",
        )}
      >
        {children || <span className="font-normal text-[#60606C]">Not set</span>}
      </span>
    </div>
  );
}

function ArchiveCampaignButton({ title, action }: { title: string; action: ArchiveAction }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="h-[35px] rounded-[6px] border-[#E4E4E7] bg-white px-3 text-xs font-semibold text-[#18181B] shadow-none hover:bg-[#FAFAFB]"
          />
        }
      >
        Archive
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive &ldquo;{title}&rdquo;?</AlertDialogTitle>
          <AlertDialogDescription>
            This stops future runs for this campaign. Existing change requests, tasks, and agent run
            logs are preserved.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const result = await action();
                if (result?.error) {
                  setOpen(false);
                  toast.error(result.error);
                }
              });
            }}
          >
            {pending ? "Archiving…" : "Archive campaign"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
