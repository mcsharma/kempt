import { TaskType } from "@/generated/prisma/enums";

export type PromptChangeRequest = {
  id: string;
  description: string;
  baseBranch: string;
  taskType: TaskType;
  taskOptions: unknown;
  repository: {
    fullName: string;
  };
  runbook: {
    title: string;
    slug: string;
    contentMd: string;
  };
  tasks: Array<{
    id: string;
    filePath: string;
    lineStart: number | null;
    lineEnd: number | null;
    commitHash: string;
    description: string;
  }>;
};

function describeTaskTypeGuidance(taskType: TaskType, taskOptions: unknown): string {
  const opts =
    taskOptions && typeof taskOptions === "object" && !Array.isArray(taskOptions)
      ? (taskOptions as Record<string, unknown>)
      : {};

  switch (taskType) {
    case TaskType.LINT_FIX: {
      const rule = typeof opts.lintRule === "string" && opts.lintRule ? opts.lintRule : null;
      return rule
        ? `Task type: Lint fix (rule: \`${rule}\`). Fix the root cause of the lint violation cleanly; do not add lint-disable comments unless explicitly allowed by the runbook.`
        : "Task type: Lint fix. Fix the root cause of each lint violation cleanly without silencing rules.";
    }
    case TaskType.FIX_TESTS: {
      return "Task type: Fix tests. Diagnose the failures, make minimal targeted fixes, and re-run the relevant test suite to verify they pass.";
    }
    case TaskType.WRITE_TESTS: {
      return "Task type: Write tests. Match the repository's existing test framework and conventions, and run the new tests to confirm they pass.";
    }
    case TaskType.REFACTOR: {
      return "Task type: Refactor. Preserve existing external behavior while applying the requested structural improvement cleanly.";
    }
    case TaskType.CODE_MIGRATION: {
      return "Task type: Code migration. Migrate the listed occurrences completely and consistently according to the runbook.";
    }
  }
}

function formatLineRange(lineStart: number | null, lineEnd: number | null): string {
  if (lineStart === null) {
    return "whole file";
  }
  if (lineEnd === null || lineEnd === lineStart) {
    return `line ${lineStart}`;
  }
  return `lines ${lineStart}-${lineEnd}`;
}

export function buildPrompts(
  changeRequest: PromptChangeRequest,
  baseCommitSha: string,
): { systemPrompt: string; userPrompt: string } {
  const taskGuidance = describeTaskTypeGuidance(changeRequest.taskType, changeRequest.taskOptions);

  const systemPrompt = [
    "You are Kempt, an autonomous software engineering agent making focused, review-ready code changes in a git repository.",
    "",
    "Operating rules:",
    "1. Always inspect the relevant files with `read_file` before editing them.",
    "2. Keep your changes minimal, clean, and strictly scoped to the assigned tasks and runbook.",
    "3. Follow the conventions and verification steps described in the runbook below (for example, running linters, typechecks, or tests with `run_command`).",
    "4. Do NOT run `git commit`, `git push`, or switch branches. Leave your finished edits in the working tree; the harness will stage and commit them after you call `finish`.",
    "5. When your edits are complete and verified, call the `finish` tool with a concise commit title (imperative, <= 72 chars), optional commit body, and summary.",
    "6. If the tasks are already resolved, impossible, or blocked by a missing prerequisite, call the `fail` tool with a clear explanation instead of making speculative edits.",
    "",
    taskGuidance,
    "",
    `<runbook title="${changeRequest.runbook.title}" slug="${changeRequest.runbook.slug}">`,
    changeRequest.runbook.contentMd.trim() || "(No additional runbook instructions provided.)",
    "</runbook>",
  ].join("\n");

  const taskLines =
    changeRequest.tasks.length > 0
      ? changeRequest.tasks.map((task, idx) => {
          const range = formatLineRange(task.lineStart, task.lineEnd);
          const shaNote =
            task.commitHash && task.commitHash !== baseCommitSha
              ? ` (scanned at commit ${task.commitHash.slice(0, 10)}; verify current line numbers)`
              : "";
          return `${idx + 1}. \`${task.filePath}\` (${range})${shaNote}: ${task.description}`;
        })
      : ["(No individual task rows attached; follow the change request description and runbook.)"];

  const userPrompt = [
    `Repository: ${changeRequest.repository.fullName}`,
    `Branch: ${changeRequest.baseBranch} (HEAD ${baseCommitSha.slice(0, 10)})`,
    `Change Request ID: ${changeRequest.id}`,
    "",
    "Goal:",
    changeRequest.description,
    "",
    "Assigned tasks:",
    ...taskLines,
    "",
    "Inspect the repository, implement the fixes, verify them, and call `finish` when ready.",
  ].join("\n");

  return { systemPrompt, userPrompt };
}
