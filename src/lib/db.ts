import "server-only";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { createPrismaClient } from "@/lib/prisma-client";

// Reuse one client (and connection pool) across hot reloads in development.
// Typed loosely: after a regenerate, the cached client is from a different PrismaClient class.
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient | { $disconnect(): Promise<void> };
};

function cachedClient() {
  const cached = globalForPrisma.prisma;
  if (cached instanceof PrismaClient) {
    return cached;
  }
  // After `prisma generate` the dev server reloads a new PrismaClient class, and a client
  // made from the old one lacks the new models. Replace it rather than reuse it.
  if (cached) {
    void cached.$disconnect();
  }
  return createPrismaClient(env.DATABASE_URL);
}

export const prisma = cachedClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
