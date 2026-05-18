import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function canViewDocument(params: {
  currentUserId: string;
  currentUserRole: string;
  managedUnitId?: string | null;
  document: {
    createdById: string;
    lastProcessedTicket: {
      requesterId: string;
      originalRequesterId: string | null;
      assigneeId: string | null;
      targetUnitId: string | null;
    } | null;
  };
}) {
  if (params.document.createdById === params.currentUserId) {
    return true;
  }

  if (params.currentUserRole === "DIRECTOR") {
    return true;
  }

  const ticket = params.document.lastProcessedTicket;
  if (!ticket) {
    return false;
  }

  if (ticket.requesterId === params.currentUserId || ticket.originalRequesterId === params.currentUserId || ticket.assigneeId === params.currentUserId) {
    return true;
  }

  if (params.currentUserRole === "UNIT_MANAGER" && params.managedUnitId && ticket.targetUnitId === params.managedUnitId) {
    return true;
  }

  return false;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const params = await context.params;
  const document = await prisma.managedDocument.findUnique({
    where: { id: params.id },
    select: {
      createdById: true,
      customLetterheadBytes: true,
      customLetterheadMimeType: true,
      customLetterheadName: true,
      lastProcessedTicket: {
        select: {
          requesterId: true,
          originalRequesterId: true,
          assigneeId: true,
          targetUnitId: true,
        },
      },
    },
  });

  if (!document || !document.customLetterheadBytes || !document.customLetterheadMimeType) {
    return new NextResponse("Not found", { status: 404 });
  }

  if (
    !canViewDocument({
      currentUserId: currentUser.id,
      currentUserRole: currentUser.role,
      managedUnitId: currentUser.managedUnit?.id ?? null,
      document: {
        createdById: document.createdById,
        lastProcessedTicket: document.lastProcessedTicket,
      },
    })
  ) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  return new NextResponse(document.customLetterheadBytes, {
    headers: {
      "Content-Type": document.customLetterheadMimeType,
      "Content-Disposition": `inline; filename="${encodeURIComponent(document.customLetterheadName ?? "letterhead")}"`,
    },
  });
}

