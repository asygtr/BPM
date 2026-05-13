export type RequestClass = "INCIDENT" | "REQUEST" | "TASK";

export type WorkflowTemplateMeta = {
  requestClass: RequestClass;
  requiresApproval: boolean;
  summary: string;
};

export type RequestCategoryId = "incident" | "procurement" | "leave" | "task";

export const requestCategoryLabels: Record<RequestCategoryId, string> = {
  incident: "Arıza Talepleri",
  procurement: "Satın Alım Talepleri",
  leave: "İzin Talepleri",
  task: "Görevler",
};

export const requestCategoryDescriptions: Record<RequestCategoryId, string> = {
  incident: "Teknik arıza, erişim veya sistem kaynaklı sorun kayıtları.",
  procurement: "Ekipman, lisans, kırtasiye ve satın alım ihtiyaçları.",
  leave: "Yasal izin başvuruları ve tarih bazlı izin talepleri.",
  task: "Operasyon, evrak, teslimat ve planlı iş kayıtları.",
};

export const requestClassLabels: Record<RequestClass, string> = {
  INCIDENT: "Arıza",
  REQUEST: "Talep",
  TASK: "Görev",
};

export const requestClassDescriptions: Record<RequestClass, string> = {
  INCIDENT: "Beklenmeyen sorun, kesinti veya arıza kayıtları",
  REQUEST: "Yeni ihtiyaç, erişim, ekipman veya satın alma talepleri",
  TASK: "Planlı iş, takip, kurulum veya operasyon görevleri",
};

export const workflowTemplateMetaBySlug: Record<string, WorkflowTemplateMeta> = {
  "pc-acilmiyor": {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Cihaz veya altyapı arızası",
  },
  "pc-yavas": {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Performans kaynaklı arıza kaydı",
  },
  "monitor-sorunu": {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Görüntü ya da donanım arızası",
  },
  "yazici-sorunu": {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Çıktı veya cihaz arızası",
  },
  "klavye-mouse": {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Çevre birimi arızası",
  },
  "ag-baglantisi": {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Ağ ya da bağlantı kesintisi",
  },
  outlook: {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Uygulama kaynaklı sorun",
  },
  office: {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Uygulama kaynaklı sorun",
  },
  erp: {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Kurumsal uygulama sorunu",
  },
  vpn: {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Bağlantı veya erişim sorunu",
  },
  "dosya-erisimi": {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Dosya ya da klasör sorunu",
  },
  yetki: {
    requestClass: "REQUEST",
    requiresApproval: false,
    summary: "Yetki veya erişim isteği",
  },
  kurulum: {
    requestClass: "TASK",
    requiresApproval: false,
    summary: "Kurulum veya planlı iş kaydı",
  },
  "yeni-ekipman": {
    requestClass: "REQUEST",
    requiresApproval: true,
    summary: "Yeni ekipman veya satın alım talebi",
  },
  "pc-degisim": {
    requestClass: "REQUEST",
    requiresApproval: true,
    summary: "Cihaz değişimi veya yenileme talebi",
  },
  "ek-lisans": {
    requestClass: "REQUEST",
    requiresApproval: true,
    summary: "Lisans ya da bütçe gerektiren istek",
  },
  "saha-kurulum": {
    requestClass: "TASK",
    requiresApproval: false,
    summary: "Planlı kurulum veya yerinde iş",
  },
  "envanter-guncelleme": {
    requestClass: "TASK",
    requiresApproval: false,
    summary: "Operasyonel takip görevi",
  },
  "izin-talebi": {
    requestClass: "REQUEST",
    requiresApproval: true,
    summary: "Yasal izin talebi",
  },
  "hardware-diger": {
    requestClass: "INCIDENT",
    requiresApproval: false,
    summary: "Serbest arıza kaydı",
  },
  "software-diger": {
    requestClass: "REQUEST",
    requiresApproval: false,
    summary: "Serbest iş kaydı",
  },
};

export function getWorkflowTemplateMeta(slug: string): WorkflowTemplateMeta {
  return workflowTemplateMetaBySlug[slug] ?? {
    requestClass: "REQUEST",
    requiresApproval: false,
    summary: "Genel iş kaydı",
  };
}

const procurementTemplateSlugs = new Set([
  "yeni-ekipman",
  "pc-degisim",
  "ek-lisans",
  "kirtasiye-talebi",
  "satin-alma",
]);

const taskTemplateSlugs = new Set([
  "kurulum",
  "saha-kurulum",
  "envanter-guncelleme",
  "evrak-teslim",
  "servis-teslimi",
  "zimmet-teslim",
  "ofis-tasima",
  "toplanti-hazirlik",
  "bakim-destek",
  "banka-isleri",
  "fatura-masraf",
  "ik-evraki",
  "seyahat-organizasyon",
  "raporlama-destek",
  "sozlesme-yazi",
]);

export function getRequestCategoryForTemplate(slug: string, requestClass: RequestClass): RequestCategoryId {
  if (slug === "izin-talebi") {
    return "leave";
  }

  if (procurementTemplateSlugs.has(slug)) {
    return "procurement";
  }

  if (requestClass === "INCIDENT") {
    return "incident";
  }

  if (taskTemplateSlugs.has(slug) || requestClass === "TASK") {
    return "task";
  }

  return "procurement";
}
