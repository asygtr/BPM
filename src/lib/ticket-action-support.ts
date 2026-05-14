import { Prisma, TicketStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { sendTicketActivityNotification } from "@/lib/ticket-notifications";
import { createUserNotifications } from "@/lib/user-notifications";

export async function notifyTicketParticipants(params: {
  ticketId: string;
  actorName: string;
  summary: string;
}) {
  const ticket = await prisma.ticket.findUnique({
    where: { id: params.ticketId },
    select: {
      ticketNo: true,
      title: true,
      customIssueText: true,
      status: true,
      requester: {
        select: {
          fullName: true,
          email: true,
        },
      },
      assignee: {
        select: {
          fullName: true,
          email: true,
        },
      },
    },
  });

  if (!ticket) {
    return;
  }

  await sendTicketActivityNotification({
    ticketNo: ticket.ticketNo,
    title: ticket.customIssueText || ticket.title,
    status: ticket.status,
    actorName: params.actorName,
    summary: params.summary,
    requester: ticket.requester,
    assignee: ticket.assignee,
  });
}

export async function resolveOperationTypeLabel(code: string | null | undefined) {
  const normalizedCode = code?.trim() ?? "";
  if (!normalizedCode) {
    return null;
  }

  const operationType = await prisma.operationType.findUnique({
    where: { code: normalizedCode },
    select: { label: true },
  });

  return operationType?.label ?? normalizedCode;
}

export async function createOperationalNotifications(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    ticketNo: string;
    targetUnitId?: string | null;
    requesterId: string;
    requesterName: string;
    managerId?: string | null;
    actingUserName: string;
    assigneeId?: string | null;
    actionLabel: string;
    requesterDescription: string;
    managerDescription?: string;
    assigneeDescription?: string;
    requesterTitle?: string;
    managerTitle?: string;
    assigneeTitle?: string;
  },
) {
  void params.targetUnitId;
  void params.requesterName;

  await createUserNotifications(tx, [
    {
      userId: params.requesterId,
      ticketId: params.ticketId,
      title: params.requesterTitle ?? `${params.ticketNo} güncellendi`,
      description: params.requesterDescription,
      href: `/tickets?ticket=${params.ticketId}`,
    },
    {
      userId: params.managerId,
      ticketId: params.ticketId,
      title: params.managerTitle ?? `${params.ticketNo} ${params.actionLabel}`,
      description: params.managerDescription ?? `${params.actingUserName} kayıt üzerinde işlem yaptı.`,
      href: `/incoming-tickets?ticket=${params.ticketId}`,
    },
    {
      userId: params.assigneeId,
      ticketId: params.ticketId,
      title: params.assigneeTitle ?? `${params.ticketNo} size geldi`,
      description: params.assigneeDescription ?? `${params.actingUserName} kayıtla ilgili bir işlem yaptı.`,
      href: `/incoming-tickets?ticket=${params.ticketId}`,
    },
  ]);
}

export function revalidateTicketPages(options?: {
  includeGate?: boolean;
  includeHome?: boolean;
}) {
  if (options?.includeHome ?? true) {
    revalidatePath("/");
  }

  if (options?.includeGate) {
    revalidatePath("/gate");
  }

  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");
}

export function getStatusLabel(status: TicketStatus) {
  const labels: Record<TicketStatus, string> = {
    NEW: "Yeni",
    ON_APPROVAL: "Onay bekliyor",
    APPROVED: "Yönlendirildi",
    IN_PROGRESS: "İşlemde",
    WAITING: "Beklemede",
    RESOLVED: "Tamamlandı",
    REJECTED: "Reddedildi",
    CLOSED: "Kapandı",
  };

  return labels[status];
}
