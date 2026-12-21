import type { Prisma } from "@/generated/prisma/client";

/**
 * Repositories this user can pick for new work: from an installation they connected that
 * is neither removed nor suspended, and not removed from that installation.
 */
export function usableRepositoryWhere(userId: string) {
  return {
    removedAt: null,
    installation: { installedById: userId, removedAt: null, suspendedAt: null },
  } satisfies Prisma.RepositoryWhereInput;
}

/** Select this to pass the result to repositoryAccessProblem(). */
export const repositoryAccessSelect = {
  removedAt: true,
  installation: { select: { removedAt: true, suspendedAt: true, accountLogin: true } },
} satisfies Prisma.RepositorySelect;

type RepositoryAccess = Prisma.RepositoryGetPayload<{ select: typeof repositoryAccessSelect }>;

/** Why Kempt can't work on this repository right now, or null if it can. */
export function repositoryAccessProblem(repository: RepositoryAccess) {
  if (repository.installation.removedAt) {
    return `The GitHub App is no longer installed on ${repository.installation.accountLogin}, or you lost access to it.`;
  }
  if (repository.removedAt) {
    return "This repository was removed from the GitHub App installation.";
  }
  if (repository.installation.suspendedAt) {
    return `The GitHub App installation on ${repository.installation.accountLogin} is suspended.`;
  }
  return null;
}
