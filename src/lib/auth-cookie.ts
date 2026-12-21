/**
 * Prefix for Better Auth's cookies (kempt.session_token, …). Without it every
 * Better Auth app on localhost:3000 shares "better-auth.session_token", so each
 * reads the other's cookie. Shared by lib/auth.ts and proxy.ts (which can't
 * import the server-only auth config).
 */
export const AUTH_COOKIE_PREFIX = "kempt";
