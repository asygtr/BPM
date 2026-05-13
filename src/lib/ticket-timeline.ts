import { LeaveGateStatus, TicketStatus } from "@prisma/client";

export type TicketTimelineEventInput = {
  type: string;
  createdAt: Date | string;
  note?: string | null;
  actorName?: string | null;
  stepKey?: string | null;
  stepLabel?: string | null;
  decisionKey?: string | null;
  isSystem?: boolean;
  fromStatus?: TicketStatus | null;
  toStatus?: TicketStatus | null;
};

function getStatusLabel(status: TicketStatus | null | undefined) {
  if (!status) {
    return null;
  }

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

export function getTicketEventTitle(event: TicketTimelineEventInput) {
  switch (event.type) {
    case "TICKET_CREATED":
      return event.stepLabel ? `Talep oluşturuldu ve ${event.stepLabel} adımına alındı` : "Talep oluşturuldu";
    case "TICKET_APPROVED":
      return event.decisionKey === "next_approval"
        ? "Talep onaylandı ve sonraki onaya geçti"
        : "Talep onaylandı";
    case "TICKET_REJECTED":
      return "Talep reddedildi";
    case "TICKET_STATUS_CHANGED":
      return event.toStatus
        ? event.stepLabel
          ? `${event.stepLabel} adımında durum ${getStatusLabel(event.toStatus)} oldu`
          : `Durum ${getStatusLabel(event.toStatus)} oldu`
        : "Durum güncellendi";
    case "TICKET_REOPENED":
      return "Talep yeniden açıldı";
    case "TICKET_NOTE_ADDED":
      return "Güncelleme eklendi";
    case "TICKET_NOTE_UPDATED":
      return "Güncelleme düzenlendi";
    case "TICKET_NOTE_DELETED":
      return "Güncelleme silindi";
    case "LEAVE_GATE_EXIT_MARKED":
      return "Nizamiye çıkışı işlendi";
    default:
      return "Süreç hareketi";
  }
}

export function getTicketEventSummary(event: TicketTimelineEventInput) {
  if (event.note?.trim()) {
    return event.note.trim();
  }

  if (event.decisionKey === "approval_required") {
    return "Kayıt onay akışı ile başlatıldı.";
  }

  if (event.decisionKey === "direct_assignment") {
    return "Kayıt doğrudan işlem adımına yönlendirildi.";
  }

  if (event.decisionKey === "route_to_target") {
    return "Onay süreci tamamlandı ve işlem adımı açıldı.";
  }

  const fromStatus = getStatusLabel(event.fromStatus);
  const toStatus = getStatusLabel(event.toStatus);

  if (fromStatus && toStatus && fromStatus !== toStatus) {
    return `${fromStatus} durumundan ${toStatus} durumuna geçti.`;
  }

  return "Kayıtta yeni bir işlem yapıldı.";
}

export function formatTimelineDate(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;

  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  }).format(date);
}

export function getLeaveGateStatusSummary(status: LeaveGateStatus) {
  const labels: Record<LeaveGateStatus, string> = {
    PENDING: "Çıkış bekleniyor",
    EXITED: "Çıkış yapıldı",
    CANCELLED: "İptal edildi",
  };

  return labels[status];
}
