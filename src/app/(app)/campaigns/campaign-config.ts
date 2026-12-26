import { z } from "zod";
import { TaskType } from "@/generated/prisma/enums";

// Shared by the form (client) and the server actions: keep this module free of server-only code.

// ─── Task types ────────────────────────────────────────────────────────────

export const TASK_TYPES = [
  {
    value: TaskType.LINT_FIX,
    label: "Fix lint errors",
    description: "Fix every violation of one lint rule.",
  },
  {
    value: TaskType.FIX_TESTS,
    label: "Fix failing tests",
    description: "Make failing or flaky tests pass.",
  },
  {
    value: TaskType.WRITE_TESTS,
    label: "Write tests",
    description: "Add tests for code that has none.",
  },
  {
    value: TaskType.REFACTOR,
    label: "Refactor",
    description: "Restructure code without changing behaviour.",
  },
  {
    value: TaskType.CODE_MIGRATION,
    label: "Code migration",
    description: "Move from one API or library to another.",
  },
] as const satisfies ReadonlyArray<{ value: TaskType; label: string; description: string }>;

export function taskTypeLabel(taskType: TaskType) {
  return TASK_TYPES.find((t) => t.value === taskType)?.label ?? taskType;
}

/** Settings that only some task types have. Stored in Campaign.taskOptions. */
export const taskOptionsSchema = z.object({
  lintRule: z.string().trim().min(1).max(200).optional(),
});
export type TaskOptions = z.infer<typeof taskOptionsSchema>;

export function readTaskOptions(json: unknown): TaskOptions {
  const parsed = taskOptionsSchema.safeParse(json);
  return parsed.success ? parsed.data : {};
}

// ─── Schedule ──────────────────────────────────────────────────────────────

/** Index = day number, as stored in Campaign.scheduleDays (0 = Sunday). */
export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
/** Display order: Monday first. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];

export const FREQUENCIES = [
  { value: "daily", label: "Daily" },
  { value: "weekdays", label: "Weekdays" },
  { value: "weekends", label: "Weekends" },
  { value: "weekly", label: "Weekly on a day" },
  { value: "custom", label: "Specific days" },
] as const;
export type Frequency = (typeof FREQUENCIES)[number]["value"];

const PRESET_DAYS = {
  daily: [0, 1, 2, 3, 4, 5, 6],
  weekdays: [1, 2, 3, 4, 5],
  weekends: [0, 6],
} as const;

/** The days a frequency runs on. `picked` is used for weekly (first day) and custom. */
export function daysFor(frequency: Frequency, picked: number[]): number[] {
  if (frequency === "weekly") {
    return picked.length > 0 ? picked.slice(0, 1) : [1];
  }
  if (frequency === "custom") {
    return sortDays(picked);
  }
  return [...PRESET_DAYS[frequency]];
}

/** The frequency that produces exactly these days, for showing a stored schedule. */
export function frequencyOf(days: number[]): Frequency {
  if (days.length === 0) {
    return "weekdays";
  }
  const key = sortDays(days).join();
  for (const [frequency, preset] of Object.entries(PRESET_DAYS)) {
    if (preset.join() === key) {
      return frequency as Frequency;
    }
  }
  return days.length === 1 ? "weekly" : "custom";
}

function sortDays(days: number[]) {
  return [...new Set(days)].sort((a, b) => a - b);
}

export function formatHour(hour: number) {
  const suffix = hour < 12 ? "AM" : "PM";
  return `${hour % 12 === 0 ? 12 : hour % 12} ${suffix}`;
}

export function formatHour24(hour: number) {
  return `${String(hour).padStart(2, "0")}:00`;
}

export function shortTimeZone(timeZone: string | null): string {
  if (!timeZone) {
    return "";
  }
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortGeneric",
    }).formatToParts(new Date());
    const generic = parts.find((p) => p.type === "timeZoneName")?.value;
    if (generic && generic.length <= 5) {
      return generic;
    }
    const shortParts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "short",
    }).formatToParts(new Date());
    const shortName = shortParts.find((p) => p.type === "timeZoneName")?.value;
    return shortName ?? timeZone;
  } catch {
    return timeZone;
  }
}

/** "Manual only", "Weekdays at 09:00 PT", "Mondays at 17:00 UTC". */
export function describeScheduleCompact(
  days: number[],
  hour: number | null,
  timeZone: string | null,
) {
  if (days.length === 0 || hour === null) {
    return "Manual only";
  }
  const tz = shortTimeZone(timeZone);
  const at = tz ? `at ${formatHour24(hour)} ${tz}` : `at ${formatHour24(hour)}`;
  const frequency = frequencyOf(days);
  if (frequency === "daily") {
    return `Daily ${at}`;
  }
  if (frequency === "weekdays") {
    return `Weekdays ${at}`;
  }
  if (frequency === "weekends") {
    return `Weekends ${at}`;
  }
  if (frequency === "weekly") {
    return `${DAY_NAMES[days[0]]}s ${at}`;
  }
  const ordered = WEEK.filter((d) => days.includes(d));
  return `${ordered.map((d) => DAY_NAMES[d].slice(0, 3)).join(", ")} ${at}`;
}

/** "Manual", "Weekdays at 5 PM", "Mondays at 9 AM", "Mon, Wed, Fri at 6 PM". */
export function describeSchedule(days: number[], hour: number | null) {
  if (days.length === 0 || hour === null) {
    return "Manual";
  }
  const at = `at ${formatHour(hour)}`;
  const frequency = frequencyOf(days);
  if (frequency === "daily") {
    return `Daily ${at}`;
  }
  if (frequency === "weekdays") {
    return `Weekdays ${at}`;
  }
  if (frequency === "weekends") {
    return `Weekends ${at}`;
  }
  if (frequency === "weekly") {
    return `${DAY_NAMES[days[0]]}s ${at}`;
  }
  const ordered = WEEK.filter((d) => days.includes(d));
  return `${ordered.map((d) => DAY_NAMES[d].slice(0, 3)).join(", ")} ${at}`;
}

export function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// ─── Path rules ────────────────────────────────────────────────────────────

/**
 * One directory per line: "+src/pages" includes it, "-src/pages/privacy" excludes it.
 * A line without a sign is an include. Blank lines and "# comments" are ignored.
 */
export function parsePathRules(
  text: string,
): { ok: true; includePaths: string[]; excludePaths: string[] } | { ok: false; error: string } {
  const include = new Set<string>();
  const exclude = new Set<string>();

  const lines = text.split("\n");
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;

    const target = line.startsWith("-") ? exclude : include;
    const path = line
      .replace(/^[+-]\s*/, "")
      .replace(/^\.?\/+/, "")
      .replace(/\/+$/, "");
    const where = `Line ${index + 1}`;

    if (!path || path === ".")
      return { ok: false, error: `${where}: add a directory after the sign` };
    if (/[*?[\]{}]/.test(path))
      return { ok: false, error: `${where}: use directories, not wildcards` };
    if (path.split("/").some((part) => part === ".." || part === "." || part === "")) {
      return { ok: false, error: `${where}: use a plain path from the repo root, like src/pages` };
    }
    target.add(path);
  }

  for (const path of include) {
    if (exclude.has(path)) return { ok: false, error: `"${path}" is both included and excluded` };
  }
  return { ok: true, includePaths: [...include], excludePaths: [...exclude] };
}

export function formatPathRules(includePaths: string[], excludePaths: string[]) {
  return [...includePaths.map((p) => `+${p}`), ...excludePaths.map((p) => `-${p}`)].join("\n");
}

export function describeScope(includePaths: string[], excludePaths: string[]) {
  const scope =
    includePaths.length === 0
      ? "Whole repository"
      : includePaths.length === 1
        ? includePaths[0]
        : `${includePaths.length} directories`;
  return excludePaths.length ? `${scope}, ${excludePaths.length} excluded` : scope;
}

// ─── Form ──────────────────────────────────────────────────────────────────

export const MAX_CHANGE_REQUESTS_PER_RUN = 20;

export const campaignFormSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(120, "Keep it under 120 characters"),
    repositoryId: z.string().min(1, "Choose a repository"),
    runbookId: z.string().min(1, "Choose a runbook"),
    pathRules: z.string().max(10_000, "Too many path rules"),
    taskType: z.enum(TaskType, "Choose a task type"),
    lintRule: z.string().trim().max(200, "Keep it under 200 characters"),
    scheduleEnabled: z.boolean(),
    scheduleDays: z.array(z.coerce.number().int().min(0).max(6)),
    scheduleHour: z.string(),
    timezone: z.string(),
    changeRequestsPerRun: z.coerce
      .number("Enter a number")
      .int("Enter a whole number")
      .min(1, "At least 1")
      .max(MAX_CHANGE_REQUESTS_PER_RUN, `At most ${MAX_CHANGE_REQUESTS_PER_RUN}`),
  })
  .superRefine((value, ctx) => {
    if (value.taskType === TaskType.LINT_FIX && !value.lintRule) {
      ctx.addIssue({ code: "custom", path: ["lintRule"], message: "Enter the lint rule to fix" });
    }
    if (value.scheduleEnabled) {
      if (value.scheduleDays.length === 0) {
        ctx.addIssue({ code: "custom", path: ["scheduleDays"], message: "Pick at least one day" });
      }
      const hour = Number(value.scheduleHour);
      if (value.scheduleHour === "" || !Number.isInteger(hour) || hour < 0 || hour > 23) {
        ctx.addIssue({ code: "custom", path: ["scheduleHour"], message: "Choose an hour" });
      }
      if (!isTimeZone(value.timezone)) {
        ctx.addIssue({ code: "custom", path: ["timezone"], message: "Choose a time zone" });
      }
    }
  });

export type CampaignField = keyof z.input<typeof campaignFormSchema>;

export type CampaignFormState = {
  error?: string;
  fieldErrors?: Partial<Record<CampaignField, string>>;
  savedAt?: number;
};

/** What the form shows: stored values for an existing campaign, defaults for a new one. */
export type CampaignFormValues = {
  name: string;
  repositoryId: string | null;
  runbookId: string | null;
  pathRules: string;
  taskType: TaskType | null;
  lintRule: string;
  scheduleDays: number[];
  /** null for one-off campaigns (no schedule). */
  scheduleHour: number | null;
  /** null: unscheduled, or (when scheduled) use the browser's time zone. */
  timezone: string | null;
  changeRequestsPerRun: number;
};

export const NEW_CAMPAIGN: CampaignFormValues = {
  name: "",
  repositoryId: null,
  runbookId: null,
  pathRules: "",
  taskType: null,
  lintRule: "",
  scheduleDays: [...PRESET_DAYS.weekdays],
  scheduleHour: 17,
  timezone: null,
  changeRequestsPerRun: 3,
};
