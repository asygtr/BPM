"use client";

import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle, Clock3, Info, Map } from "lucide-react";
import { RequestClass, TicketBusinessStatus, TicketPriority, TicketRequestModel, TicketStatus } from "@prisma/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HelpHint } from "@/components/ui/help-hint";

export type ExecutionCardId = "overview" | "updates" | "delegation" | "execution" | "flow";
export type AuditFilter = "all" | "timeline" | "updates" | "recent";

type HedefSureSummary = {
  hedefLabel: string;
  hedefTarihiLabel: string;
  durumLabel: string;
  durumTon: "normal" | "uyari" | "kritik" | "tamam";
  metricLabel?: string;
} | null | undefined;

export function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-border/60 bg-background/80 px-3 py-2.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="max-w-[62%] text-right font-medium text-foreground">{value}</span>
    </div>
  );
}

export function BpmSignal({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex min-h-16 items-center gap-3 rounded-2xl border border-border/70 bg-background/75 px-3 py-3 shadow-[var(--shadow-xs)]">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-card text-primary">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</span>
        <span className="mt-1 block truncate text-sm font-medium text-foreground">{value}</span>
      </span>
    </div>
  );
}

export function AuditColumn({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-[var(--radius-lg)] border border-border/70 bg-background/65 p-4">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-card text-primary">
          {icon}
        </span>
        <p className="text-sm font-semibold text-foreground">{title}</p>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function BpmInboxStrip({
  statusLabel,
  assignmentReason,
  hasOwnershipActions,
  priority,
}: {
  statusLabel: string;
  assignmentReason: string;
  hasOwnershipActions: boolean;
  priority: TicketPriority;
}) {
  return (
    <div className="grid gap-2 rounded-2xl border border-border/70 bg-background/70 p-3 md:grid-cols-3">
      <SummaryRow label="İş listesi" value={hasOwnershipActions ? "Havuz / sahiplik" : "Bana atanmış"} />
      <SummaryRow label="Durum" value={statusLabel} />
      <SummaryRow label="Öncelik" value={priority === TicketPriority.URGENT ? "Acil" : priority === TicketPriority.HIGH ? "Yüksek" : "Normal"} />
      <div className="md:col-span-3">
        <div className="flex items-start gap-2 rounded-xl border border-border/60 bg-card/70 px-3 py-2.5 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="flex items-center gap-2 text-muted-foreground">
            <span className="font-medium text-foreground">Neden bende?</span>
            <HelpHint label={assignmentReason} />
          </p>
        </div>
      </div>
    </div>
  );
}

export function SlaRiskBand({ hedefSure, status }: { hedefSure: HedefSureSummary; status: TicketStatus }) {
  const tone = hedefSure?.durumTon ?? "normal";
  const isClosed = status === TicketStatus.CLOSED || status === TicketStatus.REJECTED;
  const className =
    tone === "kritik"
      ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-700/30 dark:bg-rose-700/12 dark:text-rose-100"
      : tone === "uyari"
        ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/30 dark:bg-amber-700/12 dark:text-amber-100"
        : tone === "tamam" || isClosed
          ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700/30 dark:bg-emerald-700/12 dark:text-emerald-100"
          : "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-700/30 dark:bg-sky-700/12 dark:text-sky-100";

  return (
    <div className={`rounded-[var(--radius-lg)] border px-4 py-3 ${className}`}>
      <div className="flex items-start gap-2">
        <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold">
            {hedefSure?.durumLabel ?? (isClosed ? "Süreç kapandı" : "SLA bilgisi bekleniyor")}
            <HelpHint
              label={hedefSure ? `${hedefSure.hedefLabel} • ${hedefSure.hedefTarihiLabel}` : "Hedef süre tanımı bulunursa burada risk bandı olarak görünür."}
              side="left"
            />
          </p>
        </div>
      </div>
    </div>
  );
}

export function MiniProcessMap({ status, businessStatus }: { status: TicketStatus; businessStatus?: TicketBusinessStatus | null }) {
  const items = getMiniProcessItems(status, businessStatus);

  return (
    <div className="rounded-2xl border border-border/70 bg-card/80 px-4 py-3 shadow-[var(--shadow-xs)]">
      <div className="mb-3 flex items-center gap-2">
        <Map className="h-4 w-4 text-primary" />
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Süreç haritası
          <HelpHint label="Talebin ana BPM yolunu özetler: talep, onay veya yönlendirme, işlem ve kapanış." side="left" />
        </p>
      </div>
      <div className="grid gap-2">
        {items.map((item, index) => (
          <div key={item.label} className="grid grid-cols-[auto_1fr] gap-2">
            <div className="flex flex-col items-center">
              <span className={item.done ? "h-6 w-6 rounded-full bg-emerald-600" : item.active ? "h-6 w-6 rounded-full bg-primary" : "h-6 w-6 rounded-full border border-border bg-background"} />
              {index < items.length - 1 ? <span className="h-4 w-px bg-border" /> : null}
            </div>
            <p className={item.active ? "text-sm font-semibold text-foreground" : "text-sm text-muted-foreground"}>{item.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChecklistCard({
  items,
}: {
  items: Array<{ label: string; description: string; done: boolean }>;
}) {
  return (
    <Card className="border-border/70 bg-card/90 shadow-[var(--shadow-xs)]">
      <CardHeader className="pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Kapanış öncesi kontrol</p>
        <CardTitle className="flex items-center gap-2 text-lg">
          Kapanış kontrolü
          <HelpHint label="Kapatma, çözüm veya karar öncesinde eksik kalabilecek temel kayıtları hızlıca kontrol eder." side="left" />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {items.map((item) => (
          <div key={item.label} className="flex items-start gap-2 rounded-xl border border-border/60 bg-background/80 px-3 py-2.5">
            <span className={item.done ? "mt-0.5 text-emerald-700" : "mt-0.5 text-amber-700"}>
              {item.done ? <CheckCircle className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                {item.label}
                <HelpHint label={item.description} side="left" />
              </span>
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function getMiniProcessItems(status: TicketStatus, businessStatus?: TicketBusinessStatus | null) {
  const isExternal = businessStatus === TicketBusinessStatus.WAITING_EXTERNAL;
  const isDone = status === TicketStatus.CLOSED || status === TicketStatus.RESOLVED;
  const isInWork = status === TicketStatus.APPROVED || status === TicketStatus.IN_PROGRESS || status === TicketStatus.WAITING;

  return [
    { label: "Talep", done: true, active: false },
    { label: "Onay / yönlendirme", done: status !== TicketStatus.NEW && status !== TicketStatus.ON_APPROVAL, active: status === TicketStatus.NEW || status === TicketStatus.ON_APPROVAL },
    { label: isExternal ? "Alt birim bekleniyor" : "İşlem", done: isDone, active: isInWork || isExternal },
    { label: "Kapanış", done: status === TicketStatus.CLOSED, active: status === TicketStatus.RESOLVED },
  ];
}

export function getTaskChecklist({
  canShowOperationForm,
  canShowApprovalForm,
  canShowDelegationForm,
  hasAttachments,
  hasChildTickets,
  hasUpdates,
  status,
  materialsCount,
  vehicleUsageExists,
}: {
  canShowOperationForm: boolean;
  canShowApprovalForm: boolean;
  canShowDelegationForm: boolean;
  hasAttachments: boolean;
  hasChildTickets: boolean;
  hasUpdates: boolean;
  status: TicketStatus;
  materialsCount: number;
  vehicleUsageExists: boolean;
}) {
  return [
    {
      label: canShowApprovalForm ? "Karar gerekçesi" : "İlerleme notu",
      description: hasUpdates ? "Not kaydı mevcut." : "Kapatmadan veya karar vermeden önce kısa not eklenmesi önerilir.",
      done: hasUpdates,
    },
    {
      label: "Operasyon formu",
      description: canShowOperationForm ? "Yürütme paneli aktif." : "Bu görevde operasyon formu bu kullanıcı için aktif değil.",
      done: canShowOperationForm || status === TicketStatus.CLOSED,
    },
    {
      label: "Alt iş kontrolü",
      description: hasChildTickets ? "Bağlı alt talepler mevcut." : canShowDelegationForm ? "Gerekirse alt talep açılabilir." : "Alt talep gerekmiyor.",
      done: hasChildTickets || !canShowDelegationForm,
    },
    {
      label: "Kanıt / kaynak",
      description: hasAttachments || materialsCount > 0 || vehicleUsageExists ? "Ek bilgi kaydı mevcut." : "Gerekliyse dosya, malzeme veya araç kaydı eklenebilir.",
      done: hasAttachments || materialsCount > 0 || vehicleUsageExists,
    },
  ];
}

export function getAssignmentReason({
  canShowApprovalForm,
  canShowOperationForm,
  canClaimOwnership,
  targetUnitName,
  requestModel,
}: {
  canShowApprovalForm: boolean;
  canShowOperationForm: boolean;
  canClaimOwnership: boolean;
  targetUnitName?: string | null;
  requestModel?: TicketRequestModel | null;
}) {
  if (canShowApprovalForm) {
    return "Onay akışında sıradaki karar kullanıcısı olduğunuz için bu görev size gösteriliyor.";
  }

  if (canClaimOwnership) {
    return `${targetUnitName ?? "İlgili birim"} kuyruğunda sahiplik veya yönlendirme aksiyonu beklediği için burada.`;
  }

  if (canShowOperationForm) {
    return "Görev size atanmış veya işlem yetkiniz var; operasyon formu üzerinden ilerletebilirsiniz.";
  }

  if (requestModel === TicketRequestModel.DYNAMIC) {
    return "Dinamik iş akışı adımlarından biri görüntüleme veya takip yetkinize açılmış.";
  }

  return "Bu görev rolünüz ve görünürlük yetkiniz kapsamında takip alanınızda.";
}

export function getSmartFormHint(requestClass: RequestClass | null | undefined, template: string, group: string) {
  if (requestClass === RequestClass.TASK) {
    return {
      title: "Görev tipi form",
      description: "Bu kayıt operasyon işi olarak yürür. İşleme alma, iş notu, malzeme, araç ve kapanış adımlarını sırayla tamamlayın.",
    };
  }

  if (requestClass === RequestClass.REQUEST) {
    return {
      title: "Talep tipi form",
      description: "Talep için ihtiyaç, karar, yönlendirme ve sonuç bilgilerini netleştirin. Gerekirse alt birimlere iş açın.",
    };
  }

  if (template.toLocaleLowerCase("tr-TR").includes("izin") || group.toLocaleLowerCase("tr-TR").includes("izin")) {
    return {
      title: "İzin süreci",
      description: "Onay, red veya kullanıcıya açık bilgilendirme adımlarını belgeleyin. Gerekli kapı/nizamiye adımları ayrıca izlenir.",
    };
  }

  return {
    title: "Standart görev formu",
    description: "Bu alan seçili sürecin ana çalışma formudur. Karar, not, alt talep ve kapanış bilgilerini buradan yönetin.",
  };
}

export function getPrimaryTaskAction({
  canShowApprovalForm,
  canShowOperationForm,
  canShowDelegationForm,
  hasChildTickets,
  canClaimOwnership,
  status,
}: {
  canShowApprovalForm: boolean;
  canShowOperationForm: boolean;
  canShowDelegationForm: boolean;
  hasChildTickets: boolean;
  canClaimOwnership: boolean;
  status: TicketStatus;
}): { card: ExecutionCardId; label: string; buttonLabel: string; description: string } {
  if (canShowApprovalForm) {
    return {
      card: "flow",
      label: "Onay kararı ver",
      buttonLabel: "Onay ekranına git",
      description: "Bu görev şu anda karar bekliyor. Onay veya red işlemini akış panelinden tamamlayın.",
    };
  }

  if (canClaimOwnership) {
    return {
      card: canShowOperationForm ? "execution" : "updates",
      label: "Görevi sahiplen",
      buttonLabel: "Sahiplenme kontrolüne git",
      description: "Görev havuzda bekliyor. Önce sahiplenerek yürütme sorumluluğunu netleştirin.",
    };
  }

  if (canShowOperationForm) {
    return {
      card: "execution",
      label: status === TicketStatus.RESOLVED ? "Kapanışı tamamla" : "Görevi yürüt",
      buttonLabel: "Yürütme paneline git",
      description: "İşleme alma, bekletme, çözüm, kapatma, malzeme ve araç bilgileri bu alanda yönetilir.",
    };
  }

  if (canShowDelegationForm || hasChildTickets) {
    return {
      card: "delegation",
      label: "Alt işleri yönet",
      buttonLabel: "Alt talep paneline git",
      description: "Bağlı birim işlerini açın veya mevcut alt taleplerin durumunu takip edin.",
    };
  }

  return {
    card: "updates",
    label: "Güncelleme ekle",
    buttonLabel: "Not paneline git",
    description: "Bu görev için bir sonraki pratik adım ilerleme notu veya kullanıcıya açık bilgi eklemek.",
  };
}
