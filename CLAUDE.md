@AGENTS.md

## Project notes

- Next.js 16 with `cacheComponents`: anything that reads the session, `params`, `searchParams`, `usePathname()` or the database must render inside `<Suspense>`, or the build fails. Pattern: a static page shell plus an async child inside Suspense.
- Don't name files after Next.js conventions (`template`, `layout`, `loading`, `error`, `default`, `route`, `page`, …) inside `src/app`.
- Auth: `requireUser()` in `src/lib/session.ts` is the only real check. `src/proxy.ts` is cookie-only. Scope every query by `userId`.
- Prisma 7: client is generated into `src/generated/prisma` (git-ignored); import from `@/generated/prisma/client` (enums from `@/generated/prisma/enums`, safe in client components). `prisma migrate dev` no longer regenerates the client: use `pnpm db:migrate`, which does both. Config lives in `prisma.config.ts`, which loads `.env.local`. Prisma 8 is still a release candidate; stay on 7.x.
- Better Auth's `auth.api.getAccessToken` takes the Better Auth `accountId` (the `account.id` row), not `providerId`.
- shadcn uses the Base UI flavour: compose with the `render` prop (e.g. `<AlertDialogTrigger render={<Button />}>`), not `asChild`. For links styled as buttons, use `buttonVariants()` on `<Link>`/`<a>`.
- Local Postgres runs on port 5434 (`pnpm db:up`).
