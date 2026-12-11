# Racer

Schedule AI coding agents to fix one recurring problem across a repository, in small batches that people review as pull requests.

**Current scope (first pass):** sign in with GitHub, connect repositories through the GitHub App, and create, edit and delete Markdown runbooks.

## Stack

- Next.js 16 (App Router, Cache Components), TypeScript, Tailwind 4, shadcn/ui (Base UI)
- Better Auth with GitHub sign-in through the GitHub App's OAuth credentials
- Prisma 7 with the `pg` driver adapter, PostgreSQL 17
- Octokit for the GitHub App (installation tokens) and user-token calls

## Setup

Prerequisites: Node 24, pnpm, Docker.

```bash
pnpm install
cp .env.example .env.local     # then fill in the GitHub App values
pnpm db:up                     # Postgres on localhost:5434
pnpm db:migrate                # apply migrations
pnpm dev                       # http://localhost:3000
```

### GitHub App settings (dev)

| Setting | Value |
|---|---|
| Callback URL | `http://localhost:3000/api/auth/callback/github` |
| Expire user authorization tokens | On |
| Request user authorization (OAuth) during installation | **Off** |
| Setup URL | `http://localhost:3000/github/setup` |
| Redirect on update | On |
| Repository permissions | Metadata: read · Contents: read & write · Pull requests: read & write |
| Account permissions | Email addresses: read (Better Auth needs an email for users with a private one) |
| Webhook | Not used yet; can be turned off |

## How it fits together

- **Sign-in:** `/sign-in` → GitHub OAuth → `/api/auth/callback/github` (Better Auth).
- **Connecting repositories:** "Install on GitHub" → GitHub → Setup URL `/github/setup?installation_id=…`. The handler checks the installation against `GET /user/installations` with the user's token (the query parameter alone is never trusted), then stores the installation and its repositories. **Refresh** on the Repositories page re-syncs everything.
- **Authorization:** `src/proxy.ts` only checks that a session cookie exists. Every page, server action and route handler calls `requireUser()` from `src/lib/session.ts`, and every query is scoped by user ID.

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` / `build` / `start` | Next.js |
| `pnpm typecheck` | Generate route types, then `tsc` |
| `pnpm lint` | ESLint |
| `pnpm db:up` / `db:down` | Start / stop local Postgres |
| `pnpm db:migrate` | Create and apply a migration (`prisma migrate dev`) |
| `pnpm db:studio` | Prisma Studio |
