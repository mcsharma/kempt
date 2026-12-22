import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Pure-Node PrismaClient factory shared by Next.js (`src/lib/db.ts`) and standalone CLIs
 * (`src/agent/*`), without Next's `server-only` guard.
 */
export function createPrismaClient(connectionString: string) {
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}
