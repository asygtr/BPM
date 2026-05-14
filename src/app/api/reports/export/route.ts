import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { getScopedReportExportRows, parseReportFilters } from "@/lib/reporting";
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
  const rows = await getScopedReportExportRows(filters, {
    role: actor.role,
    actorId,
    managedUnitId: actor.managedUnit?.id ?? null,
  });

  const header = ["Talep No", "Başlık", "Talep Sahibi", "Atanan", "Birim", "Grup", "Sınıf", "Durum", "Öncelik", "Hedef", "Oluşturulma", "Çözülme"];
  const csvLines = [
    header.join(","),
    ...rows.map((row) =>
      [
        row.ticketNo,
        row.title,
        row.requester,
        row.assignee,
        row.unit,
        row.issueGroup,
        row.requestClass,
        row.status,
        row.priority,
        row.serviceTargetStatus ?? "-",
        row.createdAt,
        row.resolvedAt,
      ]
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
