import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { getPerformanceSnapshot, timeAsync } from "@/lib/performance-monitor";
import { pool, prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const currentUser = await getCurrentUser();

  if (!currentUser || (currentUser.role !== UserRole.ADMIN && currentUser.role !== UserRole.DIRECTOR)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const databaseCheck = await timeAsync("api.admin.performance.db-check", async () => {
    await prisma.$queryRaw`SELECT 1`;
    return "connected";
  });

  return NextResponse.json({
    status: "ok",
    database: databaseCheck,
    timestamp: new Date().toISOString(),
    pool: {
      totalCount: pool.totalCount,
      idleCount: pool.idleCount,
      waitingCount: pool.waitingCount,
    },
    snapshot: getPerformanceSnapshot(),
  });
}
