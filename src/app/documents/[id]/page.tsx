import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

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

export default async function ManagedDocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const currentUser = await getCurrentUser();
  const resolvedParams = await params;

  if (!currentUser) {
    redirect("/api/auth/signin");
  }

  const document = await prisma.managedDocument.findUnique({
    where: { id: resolvedParams.id },
    include: {
      createdBy: {
        select: {
          fullName: true,
        },
      },
      lastProcessedTicket: {
        select: {
          id: true,
          ticketNo: true,
          requesterId: true,
          originalRequesterId: true,
          assigneeId: true,
          targetUnitId: true,
        },
      },
    },
  });

  if (!document) {
    notFound();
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
    notFound();
  }
  const renderUrl = `/api/documents/${document.id}/render`;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Badge className="border border-border bg-card text-foreground">{document.documentNo}</Badge>
            <Badge className="border border-border bg-card text-foreground">{document.templateLabel}</Badge>
            {document.lastProcessedTicket?.ticketNo ? (
              <Badge className="border border-border bg-card text-foreground">Bağlı kayıt: {document.lastProcessedTicket.ticketNo}</Badge>
            ) : null}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">{document.title}</h1>
          <p className="text-sm text-muted-foreground">Hazırlayan: {document.createdBy.fullName}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {document.customLetterheadBytes ? (
            <Link href={`/api/documents/${document.id}/source`} target="_blank">
              <Button type="button" variant="outline">Kaynak dosyayı aç</Button>
            </Link>
          ) : null}
          <Link href={renderUrl} target="_blank">
            <Button type="button" variant="outline">PDF aç</Button>
          </Link>
        </div>
      </div>

      <div className="overflow-hidden rounded-[28px] border border-border/70 bg-white shadow-[var(--shadow-sm)] print:border-0 print:shadow-none">
        <iframe
          src={renderUrl}
          title={`${document.documentNo} PDF`}
          className="min-h-[78vh] w-full bg-white"
        />
      </div>
    </div>
  );
}
