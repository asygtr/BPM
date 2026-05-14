import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { buildUserImportTemplateBuffer } from "@/lib/bulk-user-import";

export async function GET() {
  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return NextResponse.json({ message: "Yetkisiz." }, { status: 401 });
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { role: true },
  });

  if (!actor || actor.role !== UserRole.ADMIN) {
    return NextResponse.json({ message: "Bu dosyayı indirme yetkiniz yok." }, { status: 403 });
  }

  const buffer = await buildUserImportTemplateBuffer();

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="personel-ice-aktarma-sablonu.xlsx"`,
    },
  });
}
