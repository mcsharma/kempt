import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-cookie";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  advanced: { cookiePrefix: AUTH_COOKIE_PREFIX },
  user: {
    additionalFields: {
      githubLogin: { type: "string", required: false, input: false },
    },
  },
  socialProviders: {
    github: {
      // The GitHub App's OAuth credentials. A GitHub App ignores OAuth scopes:
      // what the token can do is decided by the app's permissions.
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      mapProfileToUser: (profile) => ({ githubLogin: profile.login }),
      // Keep name, login and avatar in step with GitHub on every sign-in.
      overrideUserInfoOnSignIn: true,
    },
  },
  // Must be last: lets server actions set auth cookies.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
