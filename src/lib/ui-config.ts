import { ApprovalRole, LeaveDuration, LeaveType, RequestClass, TicketPriority, TicketStatus, UserRole, type AppSettings } from "@prisma/client";

export type RequestCategoryDefinition = {
  key: string;
  label: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
};

export type ServiceAreaDefinition = {
  key: string;
  label: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
};

export type UiLabels = {
  requestClass: Record<string, string>;
  ticketStatus: Record<string, string>;
  ticketPriority: Record<string, string>;
  userRole: Record<string, string>;
  approvalRole: Record<string, string>;
  leaveType: Record<string, string>;
  leaveDuration: Record<string, string>;
};

export type UiConfig = {
  requestCategories: RequestCategoryDefinition[];
  serviceAreas: ServiceAreaDefinition[];
  labels: UiLabels;
};

export const defaultRequestCategories: RequestCategoryDefinition[] = [
  { key: "incident", label: "Arıza Talepleri", description: "Teknik arıza, erişim veya sistem kaynaklı sorun kayıtları.", sortOrder: 1, isActive: true },
  { key: "procurement", label: "Satın Alım Talepleri", description: "Ekipman, lisans, kırtasiye ve satın alım ihtiyaçları.", sortOrder: 2, isActive: true },
  { key: "leave", label: "İzin Talepleri", description: "Yasal izin başvuruları ve tarih bazlı izin talepleri.", sortOrder: 3, isActive: true },
  { key: "task", label: "Görevler", description: "Operasyon, evrak, teslimat ve planlı iş kayıtları.", sortOrder: 4, isActive: true },
];

export const defaultServiceAreas: ServiceAreaDefinition[] = [
  { key: "administrative", label: "İdari İşler", description: "Genel ofis koordinasyonu, raporlama ve günlük idari destek talepleri.", sortOrder: 1, isActive: true },
  { key: "procurement", label: "Satın Alma ve Tedarik", description: "Malzeme, ekipman, teklif ve tedarik süreci ile ilgili talepler.", sortOrder: 2, isActive: true },
  { key: "finance", label: "Finans ve Banka", description: "Ödeme, banka, masraf ve finans operasyonu kayıtları.", sortOrder: 3, isActive: true },
  { key: "documents", label: "Evrak ve Resmi Süreçler", description: "İmza, doküman, resmi yazı ve kayıt teslim süreçleri.", sortOrder: 4, isActive: true },
  { key: "logistics", label: "Lojistik ve Teslimatlar", description: "Servis, kargo, zimmet, teslimat ve saha sevk talepleri.", sortOrder: 5, isActive: true },
  { key: "hr", label: "İnsan Kaynakları", description: "Personel evrakı, işe giriş ve kurumsal süreç destekleri.", sortOrder: 6, isActive: true },
  { key: "technical", label: "Teknik Destek", description: "Sistem, uygulama, cihaz, ağ ve teknik altyapı ile ilgili kayıtlar.", sortOrder: 7, isActive: true },
  { key: "facilities", label: "Ofis ve Tesis", description: "Ofis içi düzen, toplantı hazırlığı, yer değişikliği ve fiziksel ortam talepleri.", sortOrder: 8, isActive: true },
];

export const defaultUiLabels: UiLabels = {
  requestClass: {
    [RequestClass.INCIDENT]: "Arıza",
    [RequestClass.REQUEST]: "Talep",
    [RequestClass.TASK]: "Görev",
  },
  ticketStatus: {
    [TicketStatus.NEW]: "Yeni",
    [TicketStatus.ON_APPROVAL]: "Onay Bekliyor",
    [TicketStatus.APPROVED]: "Yönlendirildi",
    [TicketStatus.IN_PROGRESS]: "İşlemde",
    [TicketStatus.WAITING]: "Beklemede",
    [TicketStatus.RESOLVED]: "Tamamlandı",
    [TicketStatus.REJECTED]: "Reddedildi",
    [TicketStatus.CLOSED]: "Kapandı",
  },
  ticketPriority: {
    [TicketPriority.LOW]: "Düşük",
    [TicketPriority.MEDIUM]: "Orta",
    [TicketPriority.HIGH]: "Yüksek",
    [TicketPriority.URGENT]: "Acil",
  },
  userRole: {
    [UserRole.USER]: "Personel",
    [UserRole.MANAGER]: "Müdür",
    [UserRole.UNIT_MANAGER]: "Departman Yöneticisi",
    [UserRole.DIRECTOR]: "Direktör",
    [UserRole.ADMIN]: "Sistem Yöneticisi",
  },
  approvalRole: {
    [ApprovalRole.UNIT_MANAGER]: "Departman Yöneticisi",
    [ApprovalRole.MANAGER]: "Müdür",
    [ApprovalRole.DIRECTOR]: "Direktör",
  },
  leaveType: {
    [LeaveType.ANNUAL]: "Yıllık izin",
    [LeaveType.SICK]: "Sağlık izni",
    [LeaveType.EXCUSE]: "Mazeret izni",
    [LeaveType.UNPAID]: "Ücretsiz izin",
    [LeaveType.MATERNITY]: "Doğum izni",
    [LeaveType.PATERNITY]: "Babalık izni",
    [LeaveType.OTHER]: "Diğer",
  },
  leaveDuration: {
    [LeaveDuration.FULL_DAY]: "Tam gün",
    [LeaveDuration.HALF_DAY]: "Yarım gün",
  },
};

export const defaultUiConfig: UiConfig = {
  requestCategories: defaultRequestCategories,
  serviceAreas: defaultServiceAreas,
  labels: defaultUiLabels,
};

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value?.trim()) {
    return fallback;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function getUiConfigFromSettings(settings?: Pick<AppSettings, "requestCategoriesJson" | "serviceAreasJson" | "uiLabelsJson"> | null): UiConfig {
  const requestCategories = parseJson<RequestCategoryDefinition[]>(settings?.requestCategoriesJson, defaultRequestCategories)
    .filter((item) => item.key && item.label)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const serviceAreas = parseJson<ServiceAreaDefinition[]>(settings?.serviceAreasJson, defaultServiceAreas)
    .filter((item) => item.key && item.label)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const labelOverrides = parseJson<Partial<UiLabels>>(settings?.uiLabelsJson, {});

  return {
    requestCategories,
    serviceAreas,
    labels: {
      requestClass: { ...defaultUiLabels.requestClass, ...(labelOverrides.requestClass ?? {}) },
      ticketStatus: { ...defaultUiLabels.ticketStatus, ...(labelOverrides.ticketStatus ?? {}) },
      ticketPriority: { ...defaultUiLabels.ticketPriority, ...(labelOverrides.ticketPriority ?? {}) },
      userRole: { ...defaultUiLabels.userRole, ...(labelOverrides.userRole ?? {}) },
      approvalRole: { ...defaultUiLabels.approvalRole, ...(labelOverrides.approvalRole ?? {}) },
      leaveType: { ...defaultUiLabels.leaveType, ...(labelOverrides.leaveType ?? {}) },
      leaveDuration: { ...defaultUiLabels.leaveDuration, ...(labelOverrides.leaveDuration ?? {}) },
    },
  };
}

export function toPrettyJson(value: unknown) {
  return JSON.stringify(value, null, 2);
}
