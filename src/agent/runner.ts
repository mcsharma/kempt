import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@/generated/prisma/client";
import { AgentSessionEventType, AgentSessionStatus } from "@/generated/prisma/enums";
import { mintRepoAccessToken } from "@/lib/github-app";
import { createPrismaClient } from "@/lib/prisma-client";
import { repositoryAccessProblem, repositoryAccessSelect } from "@/lib/repositories";
import type { RecordedSessionEvent } from "@/lib/session-events";
import { loadAgentEnv } from "./env";
import {
  captureHeadDiffPatch,
  checkoutChangeRequestBranch,
  cloneRepository,
  commitAllChanges,
} from "./git";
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
      campaignId: string;
      changeRequestId: string;
      sessionId: string;
      attempt: number;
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
      campaignId: string;
      changeRequestId: string;
      sessionId: string;
      attempt: number;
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

  let sessionId: string | null = null;
  let seq = 0;
  let currentStep = 0;

  async function recordEvent(event: RecordedSessionEvent) {
    if (!sessionId) {
      return;
    }
    seq += 1;
    currentStep = Math.max(currentStep, event.step);
    await prisma.agentSessionEvent.create({
      data: {
        sessionId,
        seq,
        step: event.step,
        type: event.type,
        payload: event.payload as unknown as Prisma.InputJsonValue,
        durationMs: event.durationMs ?? null,
      },
    });
  }

  try {
    // 1. Load ChangeRequest purely from its own edges — never touches Campaign.
    const changeRequest = await prisma.changeRequest.findUnique({
      where: { id: options.changeRequestId },
      select: {
        id: true,
        userId: true,
        campaignId: true,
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

    // 3. Create the AgentSession record so every step/tool call streams to Postgres live.
    const agg = await prisma.agentSession.aggregate({
      where: { changeRequestId: changeRequest.id },
      _max: { attempt: true },
    });
    const attempt = (agg._max.attempt ?? 0) + 1;

    const session = await prisma.agentSession.create({
      data: {
        userId: changeRequest.userId,
        changeRequestId: changeRequest.id,
        attempt,
        model: env.LLM_MODEL,
        status: AgentSessionStatus.RUNNING,
        branchName,
        baseCommitSha,
      },
      select: { id: true },
    });
    sessionId = session.id;

    // 4. Build prompts and run the Muse Ember 1.1 loop.
    const { systemPrompt, userPrompt } = buildPrompts(changeRequest, baseCommitSha);
    const llm = createLlmClient({
      apiKey: env.LLM_API_KEY,
      baseURL: env.LLM_BASE_URL,
      model: env.LLM_MODEL,
      reasoningEffort: env.LLM_REASONING_EFFORT,
    });
    const workspace = new LocalWorkspace(workdir);
    const maxSteps = options.maxSteps ?? 35;

    log(`Running agent (Run #${attempt}, ${llm.model} @ ${llm.baseURL}, maxSteps=${maxSteps})...`);
    const loopResult = await runAgentLoop({
      llm,
      workspace,
      systemPrompt,
      userPrompt,
      maxSteps,
      transcriptPath,
      onEvent: recordEvent,
      log,
    });

    if (loopResult.outcome !== "finished") {
      const reason =
        loopResult.outcome === "failed"
          ? loopResult.reason
          : `Reached max steps (${maxSteps}) without calling finish.`;
      await prisma.agentSession.update({
        where: { id: sessionId },
        data: {
          status:
            loopResult.outcome === "max_steps"
              ? AgentSessionStatus.MAX_STEPS
              : AgentSessionStatus.FAILED,
          failureReason: reason,
          steps: loopResult.steps,
          promptTokens: loopResult.usage.promptTokens,
          cachedTokens: loopResult.usage.cachedTokens,
          completionTokens: loopResult.usage.completionTokens,
          reasoningTokens: loopResult.usage.reasoningTokens,
          totalTokens: loopResult.usage.totalTokens,
          finishedAt: new Date(),
        },
      });
      if (options.cleanup) {
        await fs.rm(workdir, { recursive: true, force: true });
      }
      return {
        outcome: loopResult.outcome,
        campaignId: changeRequest.campaignId,
        changeRequestId: changeRequest.id,
        sessionId,
        attempt,
        repositoryFullName: changeRequest.repository.fullName,
        reason,
        workdir,
        transcriptPath,
        steps: loopResult.steps,
        usage: loopResult.usage,
      };
    }

    // 5. Stage & commit working tree changes, then capture unified diff onto the session.
    const { commitSha, diffStat } = await commitAllChanges(workdir, {
      title: loopResult.commitTitle,
      body: loopResult.commitBody,
    });
    const diffPatch = await captureHeadDiffPatch(workdir);

    await prisma.agentSession.update({
      where: { id: sessionId },
      data: {
        status: AgentSessionStatus.SUCCEEDED,
        diffPatch,
        summary: loopResult.summary,
        steps: loopResult.steps,
        promptTokens: loopResult.usage.promptTokens,
        cachedTokens: loopResult.usage.cachedTokens,
        completionTokens: loopResult.usage.completionTokens,
        reasoningTokens: loopResult.usage.reasoningTokens,
        totalTokens: loopResult.usage.totalTokens,
        finishedAt: new Date(),
      },
    });

    if (options.cleanup) {
      await fs.rm(workdir, { recursive: true, force: true });
    }

    return {
      outcome: "committed",
      campaignId: changeRequest.campaignId,
      changeRequestId: changeRequest.id,
      sessionId,
      attempt,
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
  } catch (error) {
    if (sessionId) {
      const message = error instanceof Error ? error.message : String(error);
      try {
        await recordEvent({
          step: currentStep,
          type: AgentSessionEventType.ERROR,
          payload: { message },
        });
        await prisma.agentSession.update({
          where: { id: sessionId },
          data: {
            status: AgentSessionStatus.FAILED,
            failureReason: message,
            steps: currentStep,
            finishedAt: new Date(),
          },
        });
      } catch {
        // Preserve the original failure.
      }
    }
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}
