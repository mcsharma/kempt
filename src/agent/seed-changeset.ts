import crypto from "node:crypto";
import { parseArgs } from "node:util";
import type { Prisma } from "@/generated/prisma/client";
import { TaskType } from "@/generated/prisma/enums";
import { createPrismaClient } from "@/lib/prisma-client";
import { loadDatabaseEnv } from "./env";

const USAGE = `Create a test Changeset (+ Task) so you can run \`pnpm agent --changeset=<ID>\`.

Usage (from an existing UseCase):
  pnpm agent:seed --use-case=<ID> --file=<path> --task="<desc>" [options]

Usage (directly from Repository + Runbook, without a UseCase):
  pnpm agent:seed --repo=<owner/name> --runbook=<slug> --file=<path> --task="<desc>" [options]

Options:
  --use-case <id>        Existing UseCase ID (copies repo, runbook, taskType, taskOptions)
  --repo <owner/name>    Repository fullName (used if --use-case is omitted)
  --runbook <slug>       Runbook slug (used if --use-case is omitted)
  --task-type <type>     REFACTOR | FIX_TESTS | WRITE_TESTS | LINT_FIX | CODE_MIGRATION (default: REFACTOR)
  --lint-rule <rule>     Lint rule name when --task-type=LINT_FIX
  --base-branch <name>   Override repository defaultBranch
  --description <text>   Changeset description (defaults to --task)
  --file <path>          Task file path relative to repo root (required)
  --task <text>          Task description (required)
  --line <n>             Optional 1-based start line
  --line-end <n>         Optional 1-based end line
  --commit <sha>         Optional scan commit hash (default: HEAD)
  -h, --help             Show this help message`;

function fingerprintOf(filePath: string, taskText: string) {
  return crypto.createHash("sha256").update(`${filePath}\n${taskText.trim()}`).digest("hex");
}

function parseOptionalInt(raw: string | undefined, flag: string): number | null {
  if (raw === undefined) {
    return null;
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${flag} must be a positive integer (got "${raw}")`);
  }
  return value;
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      "use-case": { type: "string" },
      repo: { type: "string" },
      runbook: { type: "string" },
      "task-type": { type: "string" },
      "lint-rule": { type: "string" },
      "base-branch": { type: "string" },
      description: { type: "string" },
      file: { type: "string" },
      task: { type: "string" },
      line: { type: "string" },
      "line-end": { type: "string" },
      commit: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.help) {
    console.log(USAGE);
    return;
  }

  const filePath = values.file?.trim();
  const taskDescription = values.task?.trim();
  if (!filePath || !taskDescription) {
    console.error("Error: --file and --task are required.\n");
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const lineStart = parseOptionalInt(values.line, "--line");
  const lineEnd = parseOptionalInt(values["line-end"], "--line-end") ?? lineStart;
  const env = loadDatabaseEnv();
  const prisma = createPrismaClient(env.DATABASE_URL);

  try {
    let userId: string;
    let useCaseId: string | null = null;
    let repositoryId: string;
    let runbookId: string;
    let baseBranch: string;
    let taskType: TaskType;
    let taskOptions: Prisma.InputJsonValue;

    if (values["use-case"]) {
      const useCase = await prisma.useCase.findUnique({
        where: { id: values["use-case"] },
        include: { repository: { select: { defaultBranch: true } } },
      });
      if (!useCase) {
        throw new Error(`UseCase not found: ${values["use-case"]}`);
      }
      userId = useCase.userId;
      useCaseId = useCase.id;
      repositoryId = useCase.repositoryId;
      runbookId = useCase.runbookId;
      baseBranch = values["base-branch"]?.trim() || useCase.repository.defaultBranch;
      taskType = useCase.taskType;
      taskOptions = (useCase.taskOptions ?? {}) as Prisma.InputJsonValue;
    } else {
      const repoFullName = values.repo?.trim();
      const runbookSlug = values.runbook?.trim();
      if (!repoFullName || !runbookSlug) {
        throw new Error(
          "Pass either --use-case=<ID> or both --repo=<owner/name> and --runbook=<slug>.",
        );
      }

      const repository = await prisma.repository.findFirst({
        where: { fullName: repoFullName, removedAt: null },
        include: { installation: { select: { installedById: true } } },
      });
      if (!repository) {
        throw new Error(`Active repository not found: ${repoFullName}`);
      }

      userId = repository.installation.installedById;
      const runbook = await prisma.runbook.findUnique({
        where: { userId_slug: { userId, slug: runbookSlug } },
      });
      if (!runbook) {
        throw new Error(`Runbook not found with slug "${runbookSlug}" for repository owner.`);
      }

      const requestedType = (values["task-type"]?.trim() || "REFACTOR") as TaskType;
      if (!Object.values(TaskType).includes(requestedType)) {
        throw new Error(
          `Invalid --task-type "${requestedType}". Expected one of: ${Object.values(TaskType).join(", ")}`,
        );
      }

      repositoryId = repository.id;
      runbookId = runbook.id;
      baseBranch = values["base-branch"]?.trim() || repository.defaultBranch;
      taskType = requestedType;
      taskOptions =
        requestedType === TaskType.LINT_FIX && values["lint-rule"]
          ? { lintRule: values["lint-rule"].trim() }
          : {};
    }

    const description = values.description?.trim() || taskDescription;
    const commitHash = values.commit?.trim() || "HEAD";

    const changeset = await prisma.changeset.create({
      data: {
        userId,
        useCaseId,
        repositoryId,
        runbookId,
        baseBranch,
        taskType,
        taskOptions,
        description,
        tasks: {
          create: {
            userId,
            useCaseId,
            filePath,
            lineStart,
            lineEnd,
            commitHash,
            description: taskDescription,
            fingerprint: fingerprintOf(filePath, taskDescription),
          },
        },
      },
      select: { id: true },
    });

    console.log(`Created Changeset: ${changeset.id}`);
    console.log(`Run:\n  pnpm agent --changeset=${changeset.id}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
