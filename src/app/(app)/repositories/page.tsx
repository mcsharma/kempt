import { Suspense } from "react";
import type { Metadata } from "next";
import { ExternalLink, FolderGit2, Lock } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { GithubIcon } from "@/components/github-icon";
import { prisma } from "@/lib/db";
import { installAppUrl, manageInstallationUrl } from "@/lib/github";
import { requireUser } from "@/lib/session";
import { RefreshButton } from "./refresh-button";

export const metadata: Metadata = { title: "Repositories" };

const messages: Record<string, { text: string; error?: boolean }> = {
  connected: { text: "GitHub App installed. Repositories are synced." },
  install_requested: {
    text: "Install request sent. An organization owner needs to approve it on GitHub.",
  },
  installation_not_found: {
    text: "That installation isn't accessible to your GitHub account.",
    error: true,
  },
  missing_installation: { text: "GitHub didn't send an installation id.", error: true },
  github_sync_failed: { text: "Couldn't sync with GitHub. Try Refresh.", error: true },
};

export default function RepositoriesPage({ searchParams }: PageProps<"/repositories">) {
  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Repositories</h1>
          <p className="text-sm text-muted-foreground">
            Repositories the Kempt GitHub App can access. Choose which ones on GitHub.
          </p>
        </div>
        <div className="flex gap-2">
          <RefreshButton />
          <a href={installAppUrl} className={buttonVariants()}>
            <GithubIcon />
            Install on GitHub
          </a>
        </div>
      </header>

      <Suspense fallback={null}>
        <Notice searchParams={searchParams} />
      </Suspense>

      <Suspense fallback={<Skeleton className="h-48 w-full" />}>
        <InstallationList />
      </Suspense>
    </div>
  );
}

async function Notice({ searchParams }: Pick<PageProps<"/repositories">, "searchParams">) {
  const { notice, error } = await searchParams;
  const key = typeof error === "string" ? error : typeof notice === "string" ? notice : null;
  const message = key ? messages[key] : null;
  if (!message) return null;

  return (
    <Alert variant={message.error ? "destructive" : "default"}>
      <AlertDescription>{message.text}</AlertDescription>
    </Alert>
  );
}

async function InstallationList() {
  const user = await requireUser();
  const installations = await prisma.installation.findMany({
    // Removed rows are kept for the campaigns that point at them, but not listed.
    where: { installedById: user.id, removedAt: null },
    orderBy: { accountLogin: "asc" },
    include: { repositories: { where: { removedAt: null }, orderBy: { fullName: "asc" } } },
  });

  if (installations.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FolderGit2 />
          </EmptyMedia>
          <EmptyTitle>No repositories connected</EmptyTitle>
          <EmptyDescription>
            Install the Kempt GitHub App on your account or an organization, and choose the
            repositories it can work on.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <a href={installAppUrl} className={buttonVariants()}>
            <GithubIcon />
            Install GitHub App
          </a>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="space-y-6">
      {installations.map((installation) => (
        <Card key={installation.id} className="gap-0 py-0">
          <CardHeader className="border-b py-4">
            <CardTitle className="flex items-center gap-2">
              {installation.accountLogin}
              <Badge variant="secondary">
                {installation.accountType === "ORGANIZATION" ? "Organization" : "User"}
              </Badge>
              {installation.suspendedAt && <Badge variant="destructive">Suspended</Badge>}
            </CardTitle>
            <CardDescription>
              {installation.repositories.length}{" "}
              {installation.repositories.length === 1 ? "repository" : "repositories"}
            </CardDescription>
            <CardAction>
              <a
                href={manageInstallationUrl(installation)}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Configure on GitHub
                <ExternalLink />
              </a>
            </CardAction>
          </CardHeader>

          {installation.repositories.length === 0 ? (
            <p className="px-6 py-6 text-sm text-muted-foreground">
              No repositories selected for this installation.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Repository</TableHead>
                  <TableHead>Default branch</TableHead>
                  <TableHead className="pr-6 text-right">Visibility</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {installation.repositories.map((repo) => (
                  <TableRow key={repo.id}>
                    <TableCell className="pl-6">
                      <a
                        href={`https://github.com/${repo.fullName}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-sm hover:underline"
                      >
                        {repo.fullName}
                      </a>
                    </TableCell>
                    <TableCell className="font-mono text-sm text-muted-foreground">
                      {repo.defaultBranch}
                    </TableCell>
                    <TableCell className="pr-6 text-right">
                      {repo.isPrivate ? (
                        <Badge variant="outline">
                          <Lock />
                          Private
                        </Badge>
                      ) : (
                        <Badge variant="outline">Public</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      ))}
    </div>
  );
}
