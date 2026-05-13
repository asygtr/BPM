import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { ReportsDashboard } from "@/components/admin/reports-dashboard";
import { getReportOptions, getScopedReportsData, parseReportFilters } from "@/lib/reporting";
import { canViewReports } from "@/lib/permissions";

const reportSections = [
  "metrics",
  "trend",
  "statusDistribution",
  "priorityDistribution",
  "assigneePerformance",
  "unitLoad",
  "recentResolutions",
  "drilldown",
] as const;

export type ReportSectionKey = (typeof reportSections)[number];

async function requireReportsAccess() {
  const session = await getAuthSession();
  if (!session?.user?.id) redirect("/api/auth/signin");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, fullName: true, managedUnit: { select: { id: true } } },
  });

  if (!user || !canViewReports(user.role)) {
    redirect("/");
  }

  return {
    actorId: session.user.id,
    ...user,
  };
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireReportsAccess();
  const params = (await searchParams) ?? {};
  const filters = parseReportFilters(params);
  const hasReportParams = Object.keys(params).length > 0;
  const selectedSections = parseSelectedSections(params);
  const [options, reportData] = await Promise.all([
    getReportOptions({ role: user.role, actorId: user.actorId, managedUnitId: user.managedUnit?.id ?? null }),
    getScopedReportsData(filters, { role: user.role, actorId: user.actorId, managedUnitId: user.managedUnit?.id ?? null }),
  ]);

  return (
    <div className="report-page-shell">
      <ReportsDashboard
        metrics={reportData.metrics}
        statusDistribution={reportData.statusDistribution}
        priorityDistribution={reportData.priorityDistribution}
        trend={reportData.trend}
        assigneePerformance={reportData.assigneePerformance}
        unitLoad={reportData.unitLoad}
        recentResolutions={reportData.recentResolutions}
        drilldown={reportData.drilldown}
        filters={filters}
        options={options}
        exportHref={buildExportHref(filters)}
        excelExportHref={buildExcelExportHref(filters)}
        selectedSections={selectedSections}
        showResultsOnly={hasReportParams}
      />
    </div>
  );
}

function parseSelectedSections(params: Record<string, string | string[] | undefined>): ReportSectionKey[] {
  const raw = params.reportSection;
  const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const valid = values.filter((value): value is ReportSectionKey =>
    reportSections.includes(value as ReportSectionKey)
  );

  return valid.length > 0 ? valid : [...reportSections];
}

function buildExportHref(filters: ReturnType<typeof parseReportFilters>) {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(filters)) {
    if (typeof value === "boolean") {
      if (value) params.set(key, "true");
      continue;
    }

    if (value) params.set(key, value);
  }

  return `/api/reports/export?${params.toString()}`;
}

function buildExcelExportHref(filters: ReturnType<typeof parseReportFilters>) {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(filters)) {
    if (typeof value === "boolean") {
      if (value) params.set(key, "true");
      continue;
    }

    if (value) params.set(key, value);
  }

  return `/api/reports/export-excel?${params.toString()}`;
}
