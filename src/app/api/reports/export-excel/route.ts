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

  const headers = getExportHeaders(selectedColumns);
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    table { border-collapse: collapse; width: 100%; font-family: Arial, sans-serif; font-size: 12px; }
    th, td { border: 1px solid #d1d5db; padding: 8px; text-align: left; }
    th { background: #f3f4f6; font-weight: 700; }
  </style>
</head>
<body>
  ${presentation.title || presentation.description || presentation.audience ? `
  <div style="margin-bottom:16px;font-family:Arial,sans-serif;">
    ${presentation.title ? `<div style="font-size:20px;font-weight:700;color:#111827;">${escapeHtml(presentation.title)}</div>` : ""}
    ${presentation.description ? `<div style="margin-top:6px;font-size:12px;color:#4b5563;">${escapeHtml(presentation.description)}</div>` : ""}
    ${presentation.audience ? `<div style="margin-top:6px;font-size:12px;color:#374151;">Hedef: ${escapeHtml(presentation.audience)}</div>` : ""}
  </div>` : ""}
  <table>
    <thead>
      <tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr>
    </thead>
    <tbody>
      ${rows
        .map(
          (row) => `<tr>
            ${selectedColumns.map((column) => `<td>${escapeHtml(getColumnValue(row, column))}</td>`).join("")}
          </tr>`
        )
        .join("")}
    </tbody>
  </table>
</body>
</html>`;

  return new NextResponse(html, {
    headers: {
      "Content-Type": "application/vnd.ms-excel; charset=utf-8",
      "Content-Disposition": `attachment; filename="raporlama-${new Date().toISOString().slice(0, 10)}.xls"`,
    },
  });
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getExportHeaders(selectedColumns: ReportColumnKey[]) {
  return (selectedColumns.length ? selectedColumns : defaultReportColumnKeys)
    .map((key) => reportColumnDefinitions.find((column) => column.key === key)?.label ?? key);
}

function getColumnValue(row: ReportExportRow, column: ReportColumnKey) {
  return row[column] ?? "-";
}
