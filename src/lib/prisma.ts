import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

/**
 * The database suspends when idle, and the first connection can exceed Prisma's
 * 5s connect timeout while it wakes. Retry a trivial query until it answers.
 * Worst case is about 17s, leaving room for a sync inside cron-job.org's 30s limit.
 */
export async function waitForDatabase(attempts = 3, delayMs = 1000): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return;
    } catch (err) {
      if (attempt >= attempts) throw err;
      console.warn(`[DB] Not reachable (attempt ${attempt}/${attempts}), retrying...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
