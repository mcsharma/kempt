import { Suspense } from "react";
import type { Metadata, Route } from "next";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GithubIcon } from "@/components/github-icon";
import { RacerLogo } from "@/components/racer-logo";
import { getSession } from "@/lib/session";
import { SignInButton } from "./sign-in-button";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50">
      <header className="flex h-[72px] shrink-0 items-center border-b bg-background px-6">
        <RacerLogo />
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-[462px] gap-[22px] rounded-lg p-8 shadow-none ring-border">
          <CardHeader className="justify-items-center gap-[22px] px-0 text-center">
            <span className="flex size-[46px] items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <GithubIcon className="size-[23px]" />
            </span>
            <div className="space-y-[5px]">
              <CardTitle className="text-[34px] leading-[47px] font-bold tracking-[-0.03em]">
                Racer
              </CardTitle>
              <CardDescription className="text-[13px] leading-[18px] text-zinc-600">
                Schedule recurring AI fixes, one pull request at a time.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-[22px] px-0">
            <Suspense fallback={<SignInButton next={DEFAULT_NEXT} />}>
              <SignInOrRedirect searchParams={searchParams} />
            </Suspense>
            <p className="flex items-center gap-1.5 text-[11px] leading-[15px] text-muted-foreground">
              <Lock className="size-[13px]" strokeWidth={1.5} />
              Sign in with your existing GitHub account.
            </p>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

const DEFAULT_NEXT: Route = "/repositories";

/** Already signed in (a session that really validates, not just a cookie): skip the page. */
async function SignInOrRedirect({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const [{ next }, session] = await Promise.all([searchParams, getSession()]);
  const target = safeNext(next);
  if (session) redirect(target);
  return <SignInButton next={target} />;
}

/**
 * Only allow same-site relative paths, to avoid an open redirect. The `Route` cast is
 * the one unchecked route: it comes from the URL, so it can only be checked at runtime.
 */
function safeNext(next: string | string[] | undefined): Route {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//")) {
    return DEFAULT_NEXT;
  }
  return next as Route;
}
