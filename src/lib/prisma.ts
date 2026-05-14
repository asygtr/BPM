import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { recordPrismaQuery } from "@/lib/performance-monitor";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  pgPool: Pool | undefined;
};

const pool =
  globalForPrisma.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
  });

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg(pool),
    log: [
      { emit: "event", level: "query" },
      ...(process.env.NODE_ENV === "development"
        ? [{ emit: "stdout" as const, level: "warn" as const }]
        : []),
      { emit: "stdout", level: "error" },
    ],
  });

(prisma as unknown as {
  $on: (
    eventType: "query",
    callback: (event: { duration: number; query: string }) => void
  ) => void;
}).$on("query", (event) => {
  recordPrismaQuery({
    durationMs: event.duration,
    query: event.query,
  });
});

export { pool };

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.pgPool = pool;
}
