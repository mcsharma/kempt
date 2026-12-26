import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function runGit(args: string[], cwd?: string): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    maxBuffer: 8 * 1024 * 1024,
  });
  return stdout.trim();
}

export type CloneOptions = {
  workdir: string;
  fullName: string;
  baseBranch: string;
  /** Repo-scoped GitHub App installation token (used when localRepoPath is unset). */
  accessToken?: string;
  /** Optional local git directory to clone from during development. */
  localRepoPath?: string;
};

/**
 * Clones the target repository into a clean workspace directory.
 * When cloning from GitHub, passes the token as a one-shot HTTP header so it is never
 * persisted to `.git/config`.
 */
export async function cloneRepository(opts: CloneOptions): Promise<void> {
  await fs.rm(opts.workdir, { recursive: true, force: true });
  await fs.mkdir(path.dirname(opts.workdir), { recursive: true });

  if (opts.localRepoPath) {
    const source = path.resolve(opts.localRepoPath);
    await runGit(["clone", "--branch", opts.baseBranch, "--single-branch", source, opts.workdir]);
    return;
  }

  if (!opts.accessToken) {
    throw new Error("Missing GitHub access token for cloning repository");
  }

  const basic = Buffer.from(`x-access-token:${opts.accessToken}`).toString("base64");
  const repoUrl = `https://github.com/${opts.fullName}.git`;

  await runGit([
    "-c",
    `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic}`,
    "clone",
    "--depth",
    "50",
    "--branch",
    opts.baseBranch,
    "--single-branch",
    repoUrl,
    opts.workdir,
  ]);
}

export async function checkoutChangeRequestBranch(
  workdir: string,
  changeRequestId: string,
): Promise<{ branchName: string; baseCommitSha: string }> {
  const branchName = `kempt/${changeRequestId}`;
  await runGit(["checkout", "-b", branchName], workdir);
  const baseCommitSha = await runGit(["rev-parse", "HEAD"], workdir);
  return { branchName, baseCommitSha };
}

export async function getWorkingTreeStatus(
  workdir: string,
): Promise<{ hasChanges: boolean; statusOutput: string }> {
  const statusOutput = await runGit(["status", "--porcelain"], workdir);
  return {
    hasChanges: statusOutput.length > 0,
    statusOutput,
  };
}

export type CommitResult = {
  commitSha: string;
  diffStat: string;
};

export async function commitAllChanges(
  workdir: string,
  opts: {
    title: string;
    body?: string;
    authorName?: string;
    authorEmail?: string;
  },
): Promise<CommitResult> {
  await runGit(["add", "-A"], workdir);

  const staged = await runGit(["diff", "--cached", "--name-only"], workdir);
  if (!staged) {
    throw new Error("No staged changes to commit");
  }

  const authorName = opts.authorName ?? "Kempt Bot";
  const authorEmail = opts.authorEmail ?? "kempt[bot]@users.noreply.github.com";

  const commitArgs = [
    "-c",
    `user.name=${authorName}`,
    "-c",
    `user.email=${authorEmail}`,
    "commit",
    "-m",
    opts.title.trim(),
  ];
  if (opts.body && opts.body.trim().length > 0) {
    commitArgs.push("-m", opts.body.trim());
  }

  await runGit(commitArgs, workdir);

  const commitSha = await runGit(["rev-parse", "HEAD"], workdir);
  const diffStat = await runGit(["show", "--stat", "--oneline", "HEAD"], workdir);
  return { commitSha, diffStat };
}

/** Captures the unified diff of HEAD for browser display, capped so huge patches stay bounded. */
export async function captureHeadDiffPatch(workdir: string, maxChars = 200_000): Promise<string> {
  const patch = await runGit(["show", "--format=", "--patch", "HEAD"], workdir);
  if (patch.length <= maxChars) {
    return patch;
  }
  const omitted = patch.length - maxChars;
  return `${patch.slice(0, maxChars)}\n... [${omitted} chars truncated] ...`;
}
