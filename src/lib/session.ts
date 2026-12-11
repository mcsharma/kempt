import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

/**
 * Data access layer for the signed-in user. Every page, server action and
 * route handler that touches user data goes through requireUser(): proxy.ts
 * only does an optimistic cookie check.
 *
 * Reads request headers, so callers must render inside <Suspense>.
 */
export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session.user;
}
