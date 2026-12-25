"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft, FolderGit2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/form-field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TaskType } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import {
  DAY_NAMES,
  describeSchedule,
  describeScope,
  FREQUENCIES,
  formatHour,
  frequencyOf,
  MAX_CHANGE_REQUESTS_PER_RUN,
  daysFor,
  parsePathRules,
  TASK_TYPES,
  taskTypeLabel,
  WEEK,
  type Frequency,
  type CampaignFormState,
  type CampaignFormValues,
} from "./campaign-config";

type Action = (prev: CampaignFormState, formData: FormData) => Promise<CampaignFormState>;
type Option = { id: string; label: string };

const WEEKDAY_OPTIONS = WEEK.map((day) => ({ value: String(day), label: DAY_NAMES[day] }));

const HOURS = Array.from({ length: 24 }, (_, hour) => ({
  value: String(hour),
  label: formatHour(hour),
}));

const control = "h-9 px-2.5 text-[13px] md:text-[13px]";
const toggleItem =
  "h-8 px-2.5 text-xs font-medium data-pressed:border-indigo-200 data-pressed:bg-indigo-50 data-pressed:text-indigo-700";

// The browser's time zone, for new campaigns. Read with useSyncExternalStore so the
// server render ("UTC") and the browser's first render agree.
const noSubscribe = () => () => {};
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverTimeZone = () => "UTC";

export function CampaignForm({
  heading,
  repositoryLabel,
  action,
  initial,
  repositories,
  runbooks,
  submitLabel,
  secondaryAction,
  warning,
}: {
  heading: string;
  /** Set when editing: the repository is fixed after creation and shown under the heading. */
  repositoryLabel?: string;
  action: Action;
  initial: CampaignFormValues;
  repositories: Option[];
  runbooks: Option[];
  submitLabel: string;
  /** Rendered before the submit button, e.g. a delete button. */
  secondaryAction?: React.ReactNode;
  /** Shown above the form, e.g. why the campaign can't run right now. */
  warning?: string | null;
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
  const [frequency, setFrequency] = useState<Frequency>(frequencyOf(initial.scheduleDays));
  const [days, setDays] = useState(initial.scheduleDays);
  const [hour, setHour] = useState(String(initial.scheduleHour));
  const [chosenTimeZone, setTimeZone] = useState(initial.timezone);
  const [changeRequestsPerRun, setChangeRequestsPerRun] = useState(
    String(initial.changeRequestsPerRun),
  );

  const detectedTimeZone = useSyncExternalStore(noSubscribe, browserTimeZone, serverTimeZone);
  const timeZone = chosenTimeZone ?? detectedTimeZone;
  const [timeZones] = useState(() => {
    const zones = Intl.supportedValuesOf("timeZone");
    return zones.includes("UTC") ? zones : ["UTC", ...zones];
  });

  function changeFrequency(next: Frequency) {
    setFrequency(next);
    if (next === "weekly") setDays(days.length === 1 ? days : [1]);
    else if (next !== "custom") setDays(daysFor(next, days));
  }

  const showDays = frequency === "weekly" || frequency === "custom";
  const paths = parsePathRules(pathRules);
  const repositoryName = repositoryLabel ?? repositories.find((r) => r.id === repositoryId)?.label;

  return (
    <form action={formAction} className="mx-auto flex w-full max-w-[1000px] flex-col gap-[22px]">
      <header className="flex flex-col gap-3">
        <Link
          href="/campaigns"
          className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Campaigns
        </Link>
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="text-3xl leading-[42px] font-bold tracking-[-0.03em]">{heading}</h1>
            {repositoryLabel && (
              <p className="flex items-center gap-1.5 font-mono text-xs text-zinc-600">
                <FolderGit2 className="size-3.5" strokeWidth={1.5} />
                {repositoryLabel}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {secondaryAction}
            <Button
              type="submit"
              disabled={pending}
              className="h-9 px-3.5 text-[13px] font-semibold"
            >
              {pending ? "Saving…" : submitLabel}
            </Button>
          </div>
        </div>
      </header>

      {warning && (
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

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-4">
          <Section title="Basics" description="What this campaign is called and what it works on.">
            <Field label="Name" htmlFor="name" error={errors.name}>
              <Input
                id="name"
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Remove unused variables"
                className={control}
                aria-invalid={Boolean(errors.name)}
              />
            </Field>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field
                label="Repository"
                error={errors.repositoryId}
                hint={repositoryLabel ? "Can't be changed after creation." : undefined}
              >
                {repositoryLabel && (
                  <input type="hidden" name="repositoryId" value={repositoryId ?? ""} />
                )}
                <Select
                  name={repositoryLabel ? undefined : "repositoryId"}
                  value={repositoryId}
                  onValueChange={setRepositoryId}
                  items={repositories.map((r) => ({ value: r.id, label: r.label }))}
                  disabled={Boolean(repositoryLabel)}
                >
                  <SelectTrigger
                    aria-label="Repository"
                    aria-invalid={Boolean(errors.repositoryId)}
                    className={cn(control, "w-full font-mono text-xs md:text-xs")}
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
              </Field>
              <Field
                label="Runbook"
                error={errors.runbookId}
                hint={
                  <>
                    The instructions agents follow.{" "}
                    <Link href="/runbooks" className="underline underline-offset-2">
                      Manage runbooks
                    </Link>
                  </>
                }
              >
                <Select
                  name="runbookId"
                  value={runbookId}
                  onValueChange={setRunbookId}
                  items={runbooks.map((r) => ({ value: r.id, label: r.label }))}
                >
                  <SelectTrigger
                    aria-label="Runbook"
                    aria-invalid={Boolean(errors.runbookId)}
                    className={cn(control, "w-full")}
                  >
                    <SelectValue placeholder="Choose a runbook" />
                  </SelectTrigger>
                  <SelectContent>
                    {runbooks.map((r) => (
                      <SelectItem key={r.id} value={r.id} className="text-[13px]">
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </Section>

          <Section
            title="Scope"
            description="Directories agents may look in and change. Leave empty for the whole repository."
          >
            <Field
              label="Directories"
              htmlFor="pathRules"
              error={errors.pathRules}
              hint={
                <>
                  One per line, from the repo root. <code>+dir</code> includes it, <code>-dir</code>{" "}
                  excludes it (and everything under it).
                </>
              }
            >
              <Textarea
                id="pathRules"
                name="pathRules"
                value={pathRules}
                onChange={(e) => setPathRules(e.target.value)}
                placeholder={"+src/pages\n-src/pages/privacy"}
                rows={4}
                spellCheck={false}
                className="min-h-24 bg-zinc-50 px-2.5 font-mono text-xs leading-[18px] md:text-xs"
                aria-invalid={Boolean(errors.pathRules)}
              />
            </Field>
          </Section>

          <Section title="Task" description="The kind of change agents make. Pick one.">
            <Field label="Task type" error={errors.taskType}>
              <RadioGroup
                name="taskType"
                value={taskType}
                onValueChange={(value) => setTaskType(value as TaskType)}
                aria-label="Task type"
                className="grid gap-2 sm:grid-cols-2"
              >
                {TASK_TYPES.map((t) => (
                  <label
                    key={t.value}
                    className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors hover:bg-zinc-50 has-data-checked:border-indigo-300 has-data-checked:bg-indigo-50/60"
                  >
                    <RadioGroupItem value={t.value} className="mt-0.5" />
                    <span className="space-y-0.5">
                      <span className="block text-[13px] leading-[18px] font-semibold">
                        {t.label}
                      </span>
                      <span className="block text-xs leading-4 text-muted-foreground">
                        {t.description}
                      </span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
            </Field>

            {taskType === TaskType.LINT_FIX && (
              <Field
                label="Lint rule"
                htmlFor="lintRule"
                error={errors.lintRule}
                hint="The rule ID as your linter reports it, e.g. no-unused-vars or @typescript-eslint/no-explicit-any."
              >
                <Input
                  id="lintRule"
                  name="lintRule"
                  value={lintRule}
                  onChange={(e) => setLintRule(e.target.value)}
                  placeholder="no-unused-vars"
                  spellCheck={false}
                  className={cn(control, "font-mono text-xs md:text-xs sm:max-w-80")}
                  aria-invalid={Boolean(errors.lintRule)}
                />
              </Field>
            )}
          </Section>

          <Section title="Schedule" description="When runs start, and how much each run produces.">
            <Field label="Repeats" error={showDays ? undefined : errors.scheduleDays}>
              <ToggleGroup
                variant="outline"
                spacing={1}
                value={[frequency]}
                onValueChange={(value) => value[0] && changeFrequency(value[0] as Frequency)}
                aria-label="Repeats"
                className="flex-wrap"
              >
                {FREQUENCIES.map((f) => (
                  <ToggleGroupItem key={f.value} value={f.value} className={toggleItem}>
                    {f.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>

            {frequency === "weekly" && (
              <Field label="Day" error={errors.scheduleDays}>
                <Select
                  value={String(days[0] ?? 1)}
                  onValueChange={(value) => value !== null && setDays([Number(value)])}
                  items={WEEKDAY_OPTIONS}
                >
                  <SelectTrigger aria-label="Day" className={cn(control, "w-40")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WEEKDAY_OPTIONS.map((d) => (
                      <SelectItem key={d.value} value={d.value} className="text-[13px]">
                        {d.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}

            {frequency === "custom" && (
              <Field label="Days" error={errors.scheduleDays}>
                <ToggleGroup
                  variant="outline"
                  spacing={1}
                  multiple
                  value={days.map(String)}
                  onValueChange={(value) => setDays(daysFor("custom", value.map(Number)))}
                  aria-label="Days of the week"
                  className="flex-wrap"
                >
                  {WEEK.map((day) => (
                    <ToggleGroupItem
                      key={day}
                      value={String(day)}
                      aria-label={DAY_NAMES[day]}
                      className={cn(toggleItem, "w-11")}
                    >
                      {DAY_NAMES[day].slice(0, 3)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>
            )}
            {days.map((day) => (
              <input key={day} type="hidden" name="scheduleDays" value={day} />
            ))}

            <div className="grid gap-3.5 sm:grid-cols-[140px_minmax(0,1fr)]">
              <Field label="Hour" error={errors.scheduleHour}>
                <Select
                  name="scheduleHour"
                  value={hour}
                  onValueChange={(value) => value !== null && setHour(value)}
                  items={HOURS}
                >
                  <SelectTrigger aria-label="Hour" className={cn(control, "w-full")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HOURS.map((h) => (
                      <SelectItem key={h.value} value={h.value} className="text-[13px]">
                        {h.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Time zone" error={errors.timezone}>
                <Select
                  name="timezone"
                  value={timeZone}
                  onValueChange={(value) => value !== null && setTimeZone(value)}
                >
                  <SelectTrigger aria-label="Time zone" className={cn(control, "w-full")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {timeZones.map((zone) => (
                      <SelectItem key={zone} value={zone} className="text-[13px]">
                        {zone}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <Field
              label="Pull requests per run"
              htmlFor="changeRequestsPerRun"
              error={errors.changeRequestsPerRun}
              hint={`Each run opens at most this many pull requests (1–${MAX_CHANGE_REQUESTS_PER_RUN}).`}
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
                className={cn(control, "w-24")}
                aria-invalid={Boolean(errors.changeRequestsPerRun)}
              />
            </Field>
          </Section>
        </div>

        <Card className="gap-0 rounded-lg bg-zinc-50 py-0 shadow-none ring-border lg:sticky lg:top-4">
          <CardHeader className="border-b px-4 py-3.5 [.border-b]:pb-3.5">
            <CardTitle className="text-[15px] leading-[21px] font-semibold">Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 p-4 text-[13px]">
            <SummaryItem label="Repository" mono>
              {repositoryName}
            </SummaryItem>
            <SummaryItem label="Runbook">
              {runbooks.find((r) => r.id === runbookId)?.label}
            </SummaryItem>
            <SummaryItem label="Scope">
              {paths.ok
                ? describeScope(paths.includePaths, paths.excludePaths)
                : "Check the directories"}
            </SummaryItem>
            <SummaryItem label="Task">
              {taskType &&
                (taskType === TaskType.LINT_FIX && lintRule.trim()
                  ? `${taskTypeLabel(taskType)}: ${lintRule.trim()}`
                  : taskTypeLabel(taskType))}
            </SummaryItem>
            <SummaryItem label="Schedule">
              {days.length > 0 && (
                <>
                  {describeSchedule(days, Number(hour))}
                  <span className="block text-xs text-muted-foreground">{timeZone}</span>
                </>
              )}
            </SummaryItem>
            <SummaryItem label="Output">
              {Number(changeRequestsPerRun) > 0 &&
                `Up to ${changeRequestsPerRun} pull request${changeRequestsPerRun === "1" ? "" : "s"} per run`}
            </SummaryItem>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="gap-0 rounded-lg py-0 shadow-none ring-border">
      <CardHeader className="gap-0.5 border-b px-4 py-3.5 [.border-b]:pb-3.5">
        <CardTitle className="text-[15px] leading-[21px] font-semibold">{title}</CardTitle>
        <CardDescription className="text-xs">{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3.5 p-4">{children}</CardContent>
    </Card>
  );
}

function SummaryItem({
  label,
  mono,
  children,
}: {
  label: string;
  mono?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-0.5">
      <p className="text-[11px] font-semibold text-muted-foreground uppercase">{label}</p>
      <p className={cn("leading-[18px] break-words", mono && "font-mono text-xs")}>
        {children || <span className="text-muted-foreground">Not set</span>}
      </p>
    </div>
  );
}
