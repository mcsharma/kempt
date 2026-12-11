"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GithubIcon } from "@/components/github-icon";
import { authClient } from "@/lib/auth-client";

export function SignInButton({ next }: { next: string }) {
  const [pending, setPending] = useState(false);

  async function signIn() {
    setPending(true);
    const { error } = await authClient.signIn.social({ provider: "github", callbackURL: next });
    if (error) {
      setPending(false);
      toast.error(error.message ?? "Could not start GitHub sign-in");
    }
  }

  return (
    <Button
      size="lg"
      className="h-[42px] w-full gap-2 bg-foreground text-[13px] font-semibold text-background hover:bg-foreground/85 [&_svg:not([class*='size-'])]:size-[15px]"
      onClick={signIn}
      disabled={pending}
    >
      <GithubIcon />
      {pending ? "Redirecting to GitHub…" : "Continue with GitHub"}
    </Button>
  );
}
