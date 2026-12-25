import "server-only";
import { headers } from "next/headers";
import { App, Octokit } from "octokit";
import { GithubAccountType } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { normalizePrivateKey } from "@/lib/github-app";

const githubApp = new App({
  appId: env.GITHUB_APP_ID,
  privateKey: normalizePrivateKey(env.GITHUB_PRIVATE_KEY),
});

export const installAppUrl = `https://github.com/apps/${env.GITHUB_APP_SLUG}/installations/new`;

/** Where the owner of an installation can change which repositories it covers. */
export function manageInstallationUrl(installation: {
  githubInstallationId: bigint;
  accountLogin: string;
  accountType: GithubAccountType;
}) {
  const id = installation.githubInstallationId.toString();
  return installation.accountType === GithubAccountType.ORGANIZATION
    ? `https://github.com/organizations/${installation.accountLogin}/settings/installations/${id}`
    : `https://github.com/settings/installations/${id}`;
}

/**
 * An Octokit acting as the signed-in user (GitHub App user token).
 * Better Auth refreshes the token when it has expired.
 */
async function getUserOctokit(userId: string) {
  const account = await prisma.account.findFirst({
    where: { userId, providerId: "github" },
    select: { id: true },
  });
  if (!account) throw new Error("No GitHub account linked to this user");

  const { accessToken } = await auth.api.getAccessToken({
    body: { accountId: account.id },
    headers: await headers(),
  });
  if (!accessToken) throw new Error("Could not get a GitHub access token");

  return new Octokit({ auth: accessToken });
}

/**
 * Installations of this app that the user can access, according to GitHub.
 * This is the source of truth for authorization: never trust an
 * installation_id from a URL without checking it against this list.
 */
async function listUserInstallationIds(userId: string) {
  const octokit = await getUserOctokit(userId);
  const installations = await octokit.paginate("GET /user/installations", {
    per_page: 100,
  });
  return new Set(installations.map((i) => i.id));
}

/** Fetch one installation and its repositories from GitHub and upsert them. */
async function syncInstallation(githubInstallationId: number, userId: string) {
  const { data: inst } = await githubApp.octokit.request(
    "GET /app/installations/{installation_id}",
    { installation_id: githubInstallationId },
  );

  const account = inst.account;
  const accountLogin = account && "login" in account ? account.login : account?.slug;
  if (!accountLogin) throw new Error(`Installation ${githubInstallationId} has no account`);
  const accountType =
    account && "type" in account && account.type === "Organization"
      ? GithubAccountType.ORGANIZATION
      : GithubAccountType.USER;

  const suspendedAt = inst.suspended_at ? new Date(inst.suspended_at) : null;

  const installation = await prisma.installation.upsert({
    where: { githubInstallationId: BigInt(githubInstallationId) },
    create: {
      githubInstallationId: BigInt(githubInstallationId),
      accountLogin,
      accountType,
      installedById: userId,
      suspendedAt,
    },
    // Clears removedAt: an installation that was gone is back (app reinstalled).
    update: { accountLogin, accountType, suspendedAt, removedAt: null },
  });

  // A suspended installation can't mint tokens; keep the repos we already know about.
  if (suspendedAt) return;

  const installationOctokit = await githubApp.getInstallationOctokit(githubInstallationId);
  const repos = await installationOctokit.paginate("GET /installation/repositories", {
    per_page: 100,
  });

  await prisma.$transaction([
    ...repos.map((repo) =>
      prisma.repository.upsert({
        where: { githubRepoId: BigInt(repo.id) },
        create: {
          githubRepoId: BigInt(repo.id),
          installationId: installation.id,
          fullName: repo.full_name,
          defaultBranch: repo.default_branch,
          isPrivate: repo.private,
        },
        update: {
          installationId: installation.id,
          fullName: repo.full_name,
          defaultBranch: repo.default_branch,
          isPrivate: repo.private,
          removedAt: null,
        },
      }),
    ),
    // Repositories removed from the installation on GitHub. Soft delete: their use
    // cases and history stay, and the repo comes back if it is added again.
    prisma.repository.updateMany({
      where: {
        installationId: installation.id,
        githubRepoId: { notIn: repos.map((r) => BigInt(r.id)) },
        removedAt: null,
      },
      data: { removedAt: new Date() },
    }),
  ]);
}

/**
 * Called from the GitHub App's Setup URL after an install or a change of
 * repositories. Verifies the installation belongs to the user, then syncs it.
 */
export async function connectInstallation(githubInstallationId: number, userId: string) {
  const allowed = await listUserInstallationIds(userId);
  if (!allowed.has(githubInstallationId)) {
    throw new InstallationAccessError(githubInstallationId);
  }
  await syncInstallation(githubInstallationId, userId);
}

/**
 * Re-sync everything the user can access: picks up new installations,
 * repository changes, and removes installations that are gone.
 */
export async function refreshInstallations(userId: string) {
  const allowed = await listUserInstallationIds(userId);

  for (const id of allowed) {
    await syncInstallation(id, userId);
  }

  // Installations the user can no longer access (uninstalled, or access revoked).
  // Soft delete them and their repositories, so campaigns and history survive.
  const gone = {
    installedById: userId,
    githubInstallationId: { notIn: [...allowed].map((id) => BigInt(id)) },
    removedAt: null,
  };
  const removedAt = new Date();
  await prisma.$transaction([
    prisma.repository.updateMany({
      where: { installation: gone, removedAt: null },
      data: { removedAt },
    }),
    prisma.installation.updateMany({ where: gone, data: { removedAt } }),
  ]);
}

export class InstallationAccessError extends Error {
  constructor(id: number) {
    super(`Installation ${id} is not accessible to this user`);
    this.name = "InstallationAccessError";
  }
}
