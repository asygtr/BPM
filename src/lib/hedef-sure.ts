import { RequestClass, TicketPriority, TicketStatus } from "@prisma/client";

export type HedefSureOzeti = {
  hedefLabel: string;
  hedefTarihiLabel: string;
  durumLabel: string;
  durumTon: "normal" | "uyari" | "kritik" | "tamam";
};

function saatEkle(tarih: Date, saat: number) {
  return new Date(tarih.getTime() + saat * 60 * 60 * 1000);
}

function formatTarih(tarih: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  }).format(tarih);
}

function formatSure(saat: number) {
  if (saat < 24) {
    return `${saat} saat`;
  }

  const gun = Math.round((saat / 24) * 10) / 10;
  return `${gun} gün`;
}

function getHedefSaat(params: {
  requestClass?: RequestClass | null;
  priority: TicketPriority;
  templateSlug?: string | null;
}) {
  const { requestClass, priority, templateSlug } = params;

  if (templateSlug === "izin-talebi") {
    return 24;
  }

  if (templateSlug && ["satin-alma", "yeni-ekipman", "pc-degisim", "ek-lisans", "kirtasiye-talebi"].includes(templateSlug)) {
    return priority === TicketPriority.URGENT ? 8 : 24;
  }

  if (requestClass === RequestClass.INCIDENT) {
    if (priority === TicketPriority.URGENT) return 2;
    if (priority === TicketPriority.HIGH) return 4;
    if (priority === TicketPriority.MEDIUM) return 8;
    return 16;
  }

  if (requestClass === RequestClass.TASK) {
    return priority === TicketPriority.URGENT ? 8 : 24;
  }

  return priority === TicketPriority.URGENT ? 4 : 16;
}

function getDurumLabel(params: {
  durum: TicketStatus;
  kalanMs: number;
}) {
  const { durum, kalanMs } = params;

  if (durum === TicketStatus.CLOSED || durum === TicketStatus.RESOLVED || durum === TicketStatus.REJECTED) {
    return {
      durumLabel: "Tamamlandı",
      durumTon: "tamam" as const,
    };
  }

  if (durum === TicketStatus.WAITING) {
    return {
      durumLabel: "Beklemede",
      durumTon: "normal" as const,
    };
  }

  if (kalanMs <= 0) {
    return {
      durumLabel: "Hedef süre aşıldı",
      durumTon: "kritik" as const,
    };
  }

  const kalanSaat = kalanMs / (60 * 60 * 1000);

  if (kalanSaat <= 2) {
    return {
      durumLabel: "Süre sınırına yaklaştı",
      durumTon: "uyari" as const,
    };
  }

  return {
    durumLabel: "Süre içinde",
    durumTon: "normal" as const,
  };
}

export function getHedefSureOzeti(params: {
  createdAt: Date;
  durum: TicketStatus;
  priority: TicketPriority;
  requestClass?: RequestClass | null;
  templateSlug?: string | null;
  now?: Date;
}): HedefSureOzeti {
  const hedefSaat = getHedefSaat({
    requestClass: params.requestClass,
    priority: params.priority,
    templateSlug: params.templateSlug,
  });
  const now = params.now ?? new Date();
  const hedefTarihi = saatEkle(params.createdAt, hedefSaat);
  const kalanMs = hedefTarihi.getTime() - now.getTime();
  const durum = getDurumLabel({
    durum: params.durum,
    kalanMs,
  });

  return {
    hedefLabel: formatSure(hedefSaat),
    hedefTarihiLabel: formatTarih(hedefTarihi),
    durumLabel: durum.durumLabel,
    durumTon: durum.durumTon,
  };
}
