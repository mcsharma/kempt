import crypto from "node:crypto";
import { parseArgs } from "node:util";
import type { Prisma } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/prisma-client";
import { loadDatabaseEnv } from "./env";

const USAGE = `Create a test ChangeRequest (+ Task) for an existing Campaign so you can run \`pnpm agent --change-request=<ID>\`.

Usage:
  pnpm agent:seed --campaign=<ID> --file=<path> --task="<desc>" [options]

Options:
  --campaign <id>        Existing Campaign ID (required; imprints repo, runbook, taskType, taskOptions)
  --base-branch <name>   Override repository defaultBranch
  --description <text>   ChangeRequest description (defaults to --task)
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
      campaign: { type: "string" },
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

  const campaignId = values.campaign?.trim();
  const filePath = values.file?.trim();
  const taskDescription = values.task?.trim();
  if (!campaignId || !filePath || !taskDescription) {
    console.error("Error: --campaign, --file, and --task are required.\n");
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const lineStart = parseOptionalInt(values.line, "--line");
  const lineEnd = parseOptionalInt(values["line-end"], "--line-end") ?? lineStart;
  const env = loadDatabaseEnv();
  const prisma = createPrismaClient(env.DATABASE_URL);

  try {
    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      include: { repository: { select: { defaultBranch: true } } },
    });
    if (!campaign) {
      throw new Error(`Campaign not found: ${campaignId}`);
    }
    if (campaign.archivedAt) {
      throw new Error(`Campaign ${campaignId} is archived.`);
    }

    const baseBranch = values["base-branch"]?.trim() || campaign.repository.defaultBranch;
    const description = values.description?.trim() || taskDescription;
    const commitHash = values.commit?.trim() || "HEAD";
    const taskOptions = (campaign.taskOptions ?? {}) as Prisma.InputJsonValue;

    const changeRequest = await prisma.changeRequest.create({
      data: {
        userId: campaign.userId,
        campaignId: campaign.id,
        repositoryId: campaign.repositoryId,
        runbookId: campaign.runbookId,
        baseBranch,
        taskType: campaign.taskType,
        taskOptions,
        description,
        tasks: {
          create: {
            userId: campaign.userId,
            campaignId: campaign.id,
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

    console.log(`Created ChangeRequest: ${changeRequest.id}`);
    console.log(`Run:\n  pnpm agent --change-request=${changeRequest.id}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
