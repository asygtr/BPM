import { NextResponse } from "next/server";
import { getPerformanceSnapshot, timeAsync } from "@/lib/performance-monitor";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const started = performance.now();
    await timeAsync("api.health.db-ping", async () => {
      await prisma.$queryRaw`SELECT 1`;
    });

    return NextResponse.json({
      status: "ok",
      database: "connected",
      latencyMs: Math.round((performance.now() - started) * 100) / 100,
      metrics: {
        metricCount: getPerformanceSnapshot().metricCount,
      },
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      {
        status: "degraded",
        database: "disconnected",
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
