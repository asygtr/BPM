import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { getIncomingTicketWhere, getOutgoingTicketWhere } from "@/lib/permissions";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 401 });
  }

  const params = await context.params;
  const accessWhere = {
    OR: [
      getOutgoingTicketWhere({
        role: currentUser.role,
        actorId: currentUser.id,
        managedUnitId: currentUser.managedUnit?.id ?? null,
      }),
      getIncomingTicketWhere({
        role: currentUser.role,
        actorId: currentUser.id,
        managedUnitId: currentUser.managedUnit?.id ?? null,
        actorUnitId: currentUser.unit?.id ?? null,
      }),
    ],
  };

  const attachment = await prisma.ticketAttachment.findFirst({
    where: {
      id: params.id,
      ticket: accessWhere,
    },
    select: {
      name: true,
      mimeType: true,
      fileBytes: true,
    },
  });

  if (!attachment) {
    return NextResponse.json({ error: "Dosya bulunamadı." }, { status: 404 });
  }

  return new NextResponse(attachment.fileBytes, {
    headers: {
      "Content-Type": attachment.mimeType,
      "Content-Disposition": `attachment; filename="${encodeURIComponent(attachment.name)}"`,
    },
  });
}
