import fs from "node:fs/promises";
import path from "node:path";
import { mintRepoAccessToken } from "@/lib/github-app";
import { createPrismaClient } from "@/lib/prisma-client";
import { repositoryAccessProblem, repositoryAccessSelect } from "@/lib/repositories";
import { loadAgentEnv } from "./env";
import { checkoutChangeRequestBranch, cloneRepository, commitAllChanges } from "./git";
import { createLlmClient } from "./llm";
import { runAgentLoop, type TokenUsage } from "./loop";
import { buildPrompts } from "./prompt";
import { LocalWorkspace } from "./workspace";

export type RunChangeRequestOptions = {
  changeRequestId: string;
  /** Optional local git repo path to clone from instead of GitHub. */
  localRepoPath?: string;
  /** Optional workdir path (default: `.kempt-work/<changeRequestId>`). */
  workdir?: string;
  /** Maximum LLM turns before aborting (default: 35). */
  maxSteps?: number;
  /** Remove the cloned workspace when finished (default: false so you can inspect the commit). */
  cleanup?: boolean;
  log?: (message: string) => void;
};

export type RunChangeRequestResult =
  | {
      outcome: "committed";
      changeRequestId: string;
      repositoryFullName: string;
      branchName: string;
      baseCommitSha: string;
      commitSha: string;
      diffStat: string;
      summary: string;
      workdir: string;
      transcriptPath: string;
      steps: number;
      usage: TokenUsage;
    }
  | {
      outcome: "failed" | "max_steps";
      changeRequestId: string;
      repositoryFullName: string;
      reason: string;
      workdir: string;
      transcriptPath: string;
      steps: number;
      usage: TokenUsage;
    };

/**
 * End-to-end entrypoint for executing a single ChangeRequest and producing a local git commit.
 * Designed to be invoked both by `src/agent/cli.ts` and later by a Temporal activity.
 */
export async function runChangeRequestAgent(
  options: RunChangeRequestOptions,
): Promise<RunChangeRequestResult> {
  const log = options.log ?? ((msg: string) => console.log(msg));
  const env = loadAgentEnv();
  const prisma = createPrismaClient(env.DATABASE_URL);

  try {
    // 1. Load ChangeRequest purely from its own edges — never touches Campaign.
    const changeRequest = await prisma.changeRequest.findUnique({
      where: { id: options.changeRequestId },
      select: {
        id: true,
        description: true,
        baseBranch: true,
        taskType: true,
        taskOptions: true,
        status: true,
        repository: {
          select: {
            fullName: true,
            githubRepoId: true,
            ...repositoryAccessSelect,
            installation: {
              select: {
                githubInstallationId: true,
                removedAt: true,
                suspendedAt: true,
                accountLogin: true,
              },
            },
          },
        },
        runbook: {
          select: {
            title: true,
            slug: true,
            contentMd: true,
          },
        },
        tasks: {
          select: {
            id: true,
            filePath: true,
            lineStart: true,
            lineEnd: true,
            commitHash: true,
            description: true,
          },
          orderBy: [{ filePath: "asc" }, { lineStart: "asc" }],
        },
      },
    });

    if (!changeRequest) {
      throw new Error(`ChangeRequest not found: ${options.changeRequestId}`);
    }

    const accessProblem = repositoryAccessProblem(changeRequest.repository);
    if (accessProblem) {
      if (options.localRepoPath) {
        log(`Warning: ${accessProblem} (continuing because --local-repo was provided)`);
      } else {
        throw new Error(`Cannot run change request ${changeRequest.id}: ${accessProblem}`);
      }
    }

    const workRoot = path.resolve(process.cwd(), ".kempt-work");
    const workdir = options.workdir
      ? path.resolve(options.workdir)
      : path.join(workRoot, changeRequest.id);
    const transcriptPath = path.join(workRoot, `${changeRequest.id}.jsonl`);

    // 2. Prepare workspace & branch.
    let accessToken: string | undefined;
    if (!options.localRepoPath) {
      if (!env.GITHUB_APP_ID || !env.GITHUB_PRIVATE_KEY) {
        throw new Error(
          "GITHUB_APP_ID and GITHUB_PRIVATE_KEY are required to clone from GitHub (or pass --local-repo=<path>).",
        );
      }
      log(`Minting repo-scoped GitHub token for ${changeRequest.repository.fullName}...`);
      accessToken = await mintRepoAccessToken({
        appId: env.GITHUB_APP_ID,
        privateKey: env.GITHUB_PRIVATE_KEY,
        githubInstallationId: changeRequest.repository.installation.githubInstallationId,
        githubRepoId: changeRequest.repository.githubRepoId,
      });
    }

    log(
      options.localRepoPath
        ? `Cloning local repo ${options.localRepoPath} (${changeRequest.baseBranch}) -> ${workdir}`
        : `Cloning ${changeRequest.repository.fullName} (${changeRequest.baseBranch}) -> ${workdir}`,
    );

    await cloneRepository({
      workdir,
      fullName: changeRequest.repository.fullName,
      baseBranch: changeRequest.baseBranch,
      accessToken,
      localRepoPath: options.localRepoPath,
    });

    const { branchName, baseCommitSha } = await checkoutChangeRequestBranch(
      workdir,
      changeRequest.id,
    );
    log(`Checked out ${branchName} at ${baseCommitSha.slice(0, 10)}`);

    // 3. Build prompts and run the Muse Ember 1.1 loop.
    const { systemPrompt, userPrompt } = buildPrompts(changeRequest, baseCommitSha);
    const llm = createLlmClient({
      apiKey: env.LLM_API_KEY,
      baseURL: env.LLM_BASE_URL,
      model: env.LLM_MODEL,
      reasoningEffort: env.LLM_REASONING_EFFORT,
    });
    const workspace = new LocalWorkspace(workdir);
    const maxSteps = options.maxSteps ?? 35;

    log(`Running agent (${llm.model} @ ${llm.baseURL}, maxSteps=${maxSteps})...`);
    const loopResult = await runAgentLoop({
      llm,
      workspace,
      systemPrompt,
      userPrompt,
      maxSteps,
      transcriptPath,
      log,
    });

    if (loopResult.outcome !== "finished") {
      const reason =
        loopResult.outcome === "failed"
          ? loopResult.reason
          : `Reached max steps (${maxSteps}) without calling finish.`;
      if (options.cleanup) {
        await fs.rm(workdir, { recursive: true, force: true });
      }
      return {
        outcome: loopResult.outcome,
        changeRequestId: changeRequest.id,
        repositoryFullName: changeRequest.repository.fullName,
        reason,
        workdir,
        transcriptPath,
        steps: loopResult.steps,
        usage: loopResult.usage,
      };
    }

    // 4. Stage & commit working tree changes.
    const { commitSha, diffStat } = await commitAllChanges(workdir, {
      title: loopResult.commitTitle,
      body: loopResult.commitBody,
    });

    if (options.cleanup) {
      await fs.rm(workdir, { recursive: true, force: true });
    }

    return {
      outcome: "committed",
      changeRequestId: changeRequest.id,
      repositoryFullName: changeRequest.repository.fullName,
      branchName,
      baseCommitSha,
      commitSha,
      diffStat,
      summary: loopResult.summary,
      workdir,
      transcriptPath,
      steps: loopResult.steps,
      usage: loopResult.usage,
    };
  } finally {
    await prisma.$disconnect();
  }
}
