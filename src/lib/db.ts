import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

// Reuse one client (and connection pool) across hot reloads in development.
// Typed loosely: after a regenerate, the cached client is from a different PrismaClient class.
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient | { $disconnect(): Promise<void> };
};

function createClient() {
  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

function cachedClient() {
  const cached = globalForPrisma.prisma;
  if (cached instanceof PrismaClient) return cached;
  // After `prisma generate` the dev server reloads a new PrismaClient class, and a client
  // made from the old one lacks the new models. Replace it rather than reuse it.
  if (cached) void cached.$disconnect();
  return createClient();
}

export const prisma = cachedClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
