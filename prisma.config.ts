import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Next.js reads .env.local; load it for the Prisma CLI too (falls back to .env).
config({ path: ".env.local", quiet: true });
config({ quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // process.env, not prisma's env() helper (which throws when unset): `prisma generate`
    // runs on every `pnpm install` and needs no database, so a fresh clone can install
    // before .env.local exists. migrate/studio fail clearly on the empty URL instead.
    url: process.env.DATABASE_URL ?? "",
  },
});
