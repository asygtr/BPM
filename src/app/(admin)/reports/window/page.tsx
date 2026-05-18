import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { ReportsDashboard } from "@/components/admin/reports-dashboard";
import { getReportOptions, getScopedReportsData, parseReportFilters, parseSelectedReportColumns } from "@/lib/reporting";
import { parseReportPresentation } from "@/lib/report-presentation";
import type { ReportSectionKey } from "@/app/(admin)/reports/page";
import { canViewReports } from "@/lib/permissions";

const allSections: ReportSectionKey[] = [
  "metrics",
  "trend",
  "statusDistribution",
  "priorityDistribution",
  "assigneePerformance",
  "unitLoad",
  "recentResolutions",
  "drilldown",
];

async function requireReportsAccess() {
  const session = await getAuthSession();
  if (!session?.user?.id) redirect("/api/auth/signin");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, managedUnit: { select: { id: true } } },
  });

  if (!user || !canViewReports(user.role)) {
    redirect("/");
  }

  return {
    actorId: session.user.id,
    ...user,
  };
}

export default async function ReportsWindowPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireReportsAccess();
  const params = (await searchParams) ?? {};
  const filters = parseReportFilters(params);
  const visibleColumns = parseSelectedReportColumns(params);
  const autoPrint = readQueryFlag(params, "autoPrint");
  const presentation = parseReportPresentation(params);
  const [reportData, options] = await Promise.all([
    getScopedReportsData(filters, { role: user.role, actorId: user.actorId, managedUnitId: user.managedUnit?.id ?? null }),
    getReportOptions({ role: user.role, actorId: user.actorId, managedUnitId: user.managedUnit?.id ?? null }),
  ]);

  return (
    <div className="mx-auto w-full max-w-[1680px] px-4 py-5 md:px-6">
      <style>{`@media print { @page { size: A4 ${presentation.orientation}; margin: 10mm; } }`}</style>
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
        selectedSections={allSections}
        showResultsOnly
        hasReportRequest
        visibleColumns={visibleColumns}
        autoPrint={autoPrint}
        presentation={presentation}
      />
    </div>
  );
}

function readQueryFlag(params: Record<string, string | string[] | undefined>, key: string) {
  const value = params[key];
  const normalized = Array.isArray(value) ? value[0] : value;
  return normalized === "true";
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
