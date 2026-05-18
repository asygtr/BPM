import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { defaultReportColumnKeys, getScopedReportExportRows, parseReportFilters, parseSelectedReportColumns, reportColumnDefinitions, type ReportColumnKey, type ReportExportRow } from "@/lib/reporting";
import { parseReportPresentation } from "@/lib/report-presentation";
import { canViewReports } from "@/lib/permissions";

export async function GET(request: Request) {
  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return NextResponse.json({ message: "Yetkisiz." }, { status: 401 });
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { role: true, managedUnit: { select: { id: true } } },
  });

  if (!actor || !canViewReports(actor.role)) {
    return NextResponse.json({ message: "Bu rapora erişim yetkiniz yok." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const filters = parseReportFilters(Object.fromEntries(searchParams.entries()));
  const selectedColumns = parseSelectedReportColumns(searchParams);
  const presentation = parseReportPresentation(searchParams);
  const rows = await getScopedReportExportRows(filters, {
    role: actor.role,
    actorId,
    managedUnitId: actor.managedUnit?.id ?? null,
  });

  const header = getExportHeaders(selectedColumns);
  const csvLines = [
    ...(presentation.title ? [[presentation.title].map(escapeCsv).join(",")] : []),
    ...(presentation.description ? [[presentation.description].map(escapeCsv).join(",")] : []),
    ...(presentation.audience ? [[`Hedef: ${presentation.audience}`].map(escapeCsv).join(",")] : []),
    ...((presentation.title || presentation.description || presentation.audience) ? [""] : []),
    header.join(","),
    ...rows.map((row) =>
      selectedColumns
        .map((column) => getColumnValue(row, column))
        .map(escapeCsv)
        .join(",")
    ),
  ];

  return new NextResponse(csvLines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="raporlama-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}

function escapeCsv(value: string) {
  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}

function getExportHeaders(selectedColumns: ReportColumnKey[]) {
  return (selectedColumns.length ? selectedColumns : defaultReportColumnKeys)
    .map((key) => reportColumnDefinitions.find((column) => column.key === key)?.label ?? key);
}

function getColumnValue(row: ReportExportRow, column: ReportColumnKey) {
  return row[column] ?? "-";
}
