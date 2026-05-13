import { LeaveDuration, LeaveGateStatus, LeaveType, TicketStatus } from "@prisma/client";

export function getLeaveTypeLabel(type: LeaveType) {
  const labels: Record<LeaveType, string> = {
    ANNUAL: "Yıllık izin",
    SICK: "Sağlık izni",
    EXCUSE: "Mazeret izni",
    UNPAID: "Ücretsiz izin",
    MATERNITY: "Doğum izni",
    PATERNITY: "Babalık izni",
    OTHER: "Diğer",
  };

  return labels[type];
}

export function getLeaveDurationLabel(duration: LeaveDuration) {
  return duration === LeaveDuration.HALF_DAY ? "Yarım gün" : "Tam gün";
}

export function getLeaveGateStatusLabel(status: LeaveGateStatus) {
  const labels: Record<LeaveGateStatus, string> = {
    PENDING: "Çıkış bekleniyor",
    EXITED: "Çıkış yapıldı",
    CANCELLED: "İptal edildi",
  };

  return labels[status];
}

export function getLeaveManagerStatusSummary(params: {
  ticketStatus: TicketStatus;
  gateStatus: LeaveGateStatus;
}) {
  if (params.gateStatus === LeaveGateStatus.EXITED) {
    return "Çıkış yapıldı";
  }

  if (params.gateStatus === LeaveGateStatus.CANCELLED) {
    return "İptal edildi";
  }

  if (params.ticketStatus === TicketStatus.APPROVED || params.ticketStatus === TicketStatus.IN_PROGRESS || params.ticketStatus === TicketStatus.WAITING || params.ticketStatus === TicketStatus.RESOLVED) {
    return "İzin onaylandı - çıkış yapılmadı";
  }

  if (params.ticketStatus === TicketStatus.ON_APPROVAL) {
    return "Onay bekliyor";
  }

  return "İzin kaydı";
}
