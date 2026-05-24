"use client";

import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { TicketBusinessStatus, TicketStatus } from "@prisma/client";
import { Check, Clock3, Dot } from "lucide-react";
import { useUiConfig } from "@/components/ui-config-provider";

type ApprovalFlowStep = {
  label: string;
  approverName: string;
  state: "tamamlandi" | "sirada" | "bekliyor";
};

type TicketProcessPreviewProps = {
  status: TicketStatus;
  businessStatus?: TicketBusinessStatus | null;
  compact?: boolean;
  approvalFlow?: {
    currentLabel: string;
    steps: ApprovalFlowStep[];
  } | null;
  statusAction?: ReactNode;
};

type PreviewStep = {
  title: string;
  detail: string;
  state: "done" | "current" | "pending";
  accent: string;
};

export function TicketProcessPreview({
  status,
  businessStatus,
  compact = false,
  approvalFlow,
  statusAction,
}: TicketProcessPreviewProps) {
  const { labels } = useUiConfig();
  const steps = buildPreviewSteps(status, businessStatus, approvalFlow);
  const completedCount = steps.filter((step) => step.state === "done").length;
  const currentIndex = steps.findIndex((step) => step.state === "current");
  const progressValue =
    currentIndex >= 0
      ? Math.max(((currentIndex + 0.6) / steps.length) * 100, 8)
      : (completedCount / steps.length) * 100;
  const activeStep = steps.find((step) => step.state === "current") ?? steps[steps.length - 1];

  if (compact) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="overflow-hidden rounded-2xl border border-border/70 bg-card/80 shadow-[var(--shadow-xs)]"
      >
        <div className="bg-[linear-gradient(135deg,hsl(var(--surface-2))_0%,transparent_100%)] px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Durum önizlemesi
              </p>
              <p className="mt-1 truncate text-sm font-semibold text-foreground">{activeStep.title}</p>
            </div>
            <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${activeStep.accent}`}>
              {getStepToneLabel(activeStep.state)}
            </span>
          </div>

          <div className="mt-3 h-2 overflow-hidden rounded-full bg-background/80">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressValue}%` }}
              transition={{ duration: 0.7, ease: "easeOut" }}
              className="h-full rounded-full bg-[linear-gradient(90deg,#0f766e_0%,#0284c7_52%,#2563eb_100%)]"
            />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <MiniStat label="Genel durum" value={labels.ticketStatus[status]} />
            <MiniStat label="Adım" value={`${completedCount}/${steps.length}`} />
          </div>
        </div>

        <div className="px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Kısa özet
          </p>
          <p className="mt-2 text-sm leading-5 text-foreground">
            {getPreviewSummary(status, businessStatus, activeStep.title)}
          </p>
          {statusAction ? (
            <div className="mt-3 flex justify-end">
              {statusAction}
            </div>
          ) : null}
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className={compact ? "overflow-hidden rounded-2xl border border-border/70 bg-card/75" : "mt-5 overflow-hidden rounded-2xl border border-border/70 bg-card/75"}
    >
      <div className={compact ? "bg-[linear-gradient(135deg,hsl(var(--surface-2))_0%,transparent_100%)] px-4 py-3" : "bg-[linear-gradient(135deg,hsl(var(--surface-2))_0%,transparent_100%)] px-4 py-4"}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Durum önizlemesi
            </p>
            <p className={compact ? "mt-1 text-xs text-foreground" : "mt-2 text-sm text-foreground"}>
              Talebin hangi aşamada olduğunu ve bir sonraki adımı hızlıca görün.
            </p>
          </div>
        </div>

        <div className={compact ? "mt-3 space-y-3" : "mt-4 space-y-3"}>
          <div className="h-2 overflow-hidden rounded-full bg-background/80">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressValue}%` }}
              transition={{ duration: 0.7, ease: "easeOut" }}
              className="h-full rounded-full bg-[linear-gradient(90deg,#0f766e_0%,#0284c7_52%,#2563eb_100%)]"
            />
          </div>
          <div className={compact ? "grid gap-2 md:grid-cols-2" : "grid gap-2 md:grid-cols-3"}>
            <MiniStat label="Genel durum" value={labels.ticketStatus[status]} />
            <MiniStat label="Tamamlanan adım" value={`${completedCount}/${steps.length}`} />
            {!compact ? <MiniStat label="Aktif aşama" value={activeStep.title} /> : null}
          </div>
        </div>
      </div>

      <div className={compact ? "px-4 py-3" : "px-4 py-4"}>
        <div className="grid gap-2">
          {steps.map((step, index) => (
            <motion.div
              key={step.title}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.24, delay: index * 0.05, ease: "easeOut" }}
            >
              <div className="grid grid-cols-[auto_1fr] gap-3">
                <div className="flex min-h-full flex-col items-center">
                  <StepIcon state={step.state} />
                  {index < steps.length - 1 ? (
                    <div className="relative mt-2 flex h-full min-h-8 w-6 justify-center overflow-hidden">
                      <div className={step.state === "done" ? "w-px bg-emerald-500/40" : "w-px bg-border/80"} />
                      {step.state === "current" ? (
                        <motion.div
                          animate={{ y: ["-100%", "100%"] }}
                          transition={{ duration: 1.8, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
                          className="absolute top-0 h-6 w-1 rounded-full bg-sky-500/60 blur-[1px]"
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className={getStepContainerClass(step.state)}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-foreground">{step.title}</p>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${step.accent}`}>
                          {getStepToneLabel(step.state)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{step.detail}</p>
                    </div>
                    <StepStateLabel state={step.state} />
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>

        <div className="mt-4 rounded-xl border border-border/60 bg-background/80 px-3 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Kısa özet
          </p>
          <p className="mt-2 text-sm text-foreground">
            {getPreviewSummary(status, businessStatus, activeStep.title)}
          </p>
        </div>
        {statusAction ? (
          <div className="mt-4 flex justify-end">
            {statusAction}
          </div>
        ) : null}
      </div>
    </motion.div>
  );
}

function buildPreviewSteps(
  status: TicketStatus,
  businessStatus: TicketBusinessStatus | null | undefined,
  approvalFlow?: {
    currentLabel: string;
    steps: ApprovalFlowStep[];
  } | null,
): PreviewStep[] {
  const approvalDetail = approvalFlow
    ? approvalFlow.currentLabel
    : "Talep ilgili iş akışına yönlendirildi.";
  const processingDetail = getProcessingDetail(status, approvalFlow);
  const completionDetail = getCompletionDetail(status);

  const done = "done";
  const current = "current";
  const pending = "pending";

  if (businessStatus === TicketBusinessStatus.WAITING_EXTERNAL) {
    return [
      { title: "Talep oluşturuldu", detail: "Kayıt sisteme başarıyla eklendi.", state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Talep iletildi", detail: approvalDetail, state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Diğer birimlerden bilgi bekleniyor", detail: "Alt talepler ilgili birimlere gönderildi. Ana talep, bu birimlerden gelecek sonuçları bekliyor.", state: current, accent: "bg-sky-100 text-sky-900 dark:bg-sky-700/20 dark:text-sky-100" },
      { title: "Talep işlemde", detail: "Alt talepler tamamlandığında ana talep yeniden aktif işleme alınacak.", state: pending, accent: "bg-background text-muted-foreground" },
      { title: "Talep tamamlandı", detail: completionDetail, state: pending, accent: "bg-background text-muted-foreground" },
    ];
  }

  if (status === TicketStatus.NEW) {
    return [
      { title: "Talep oluşturuldu", detail: "Kayıt sisteme başarıyla eklendi.", state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Talep iletildi", detail: approvalDetail, state: current, accent: "bg-sky-100 text-sky-900 dark:bg-sky-700/20 dark:text-sky-100" },
      { title: "Talep işlemde", detail: "İş henüz aktif çalışma adımına alınmadı.", state: pending, accent: "bg-background text-muted-foreground" },
      { title: "Talep tamamlandı", detail: completionDetail, state: pending, accent: "bg-background text-muted-foreground" },
    ];
  }

  if (status === TicketStatus.ON_APPROVAL) {
    return [
      { title: "Talep oluşturuldu", detail: "Kayıt sisteme başarıyla eklendi.", state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Talep iletildi", detail: approvalDetail, state: current, accent: "bg-sky-100 text-sky-900 dark:bg-sky-700/20 dark:text-sky-100" },
      { title: "Talep işlemde", detail: "Onay tamamlandıktan sonra aktif işlem başlayacak.", state: pending, accent: "bg-background text-muted-foreground" },
      { title: "Talep tamamlandı", detail: completionDetail, state: pending, accent: "bg-background text-muted-foreground" },
    ];
  }

  if (status === TicketStatus.APPROVED || status === TicketStatus.IN_PROGRESS || status === TicketStatus.WAITING) {
    return [
      { title: "Talep oluşturuldu", detail: "Kayıt sisteme başarıyla eklendi.", state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Talep iletildi", detail: approvalDetail, state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Talep işlemde", detail: processingDetail, state: current, accent: "bg-sky-100 text-sky-900 dark:bg-sky-700/20 dark:text-sky-100" },
      { title: "Talep tamamlandı", detail: completionDetail, state: pending, accent: "bg-background text-muted-foreground" },
    ];
  }

  if (status === TicketStatus.RESOLVED) {
    return [
      { title: "Talep oluşturuldu", detail: "Kayıt sisteme başarıyla eklendi.", state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Talep iletildi", detail: approvalDetail, state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Talep işlemde", detail: processingDetail, state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Çözüm tamamlandı", detail: "Çözüm uygulandı, kapanış veya kullanıcı teyidi bekleniyor.", state: current, accent: "bg-sky-100 text-sky-900 dark:bg-sky-700/20 dark:text-sky-100" },
    ];
  }

  if (status === TicketStatus.CLOSED) {
    return [
      { title: "Talep oluşturuldu", detail: "Kayıt sisteme başarıyla eklendi.", state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Talep iletildi", detail: approvalDetail, state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Talep işlemde", detail: processingDetail, state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
      { title: "Talep kapatıldı", detail: "Talep kapatıldı ve süreç tamamlandı.", state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
    ];
  }

  return [
    { title: "Talep oluşturuldu", detail: "Kayıt sisteme başarıyla eklendi.", state: done, accent: "bg-emerald-100 text-emerald-900 dark:bg-emerald-700/20 dark:text-emerald-100" },
    { title: "Talep iletildi", detail: approvalDetail, state: current, accent: "bg-sky-100 text-sky-900 dark:bg-sky-700/20 dark:text-sky-100" },
    { title: "Talep işlemde", detail: "Talep bu aşamada durduruldu veya geri çevrildi.", state: pending, accent: "bg-background text-muted-foreground" },
      { title: "Talep kapatıldı", detail: "Süreç tamamlanmadan sonlandırıldı.", state: pending, accent: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" },
  ];
}

function getProcessingDetail(
  status: TicketStatus,
  approvalFlow?: {
    currentLabel: string;
    steps: ApprovalFlowStep[];
  } | null,
) {
  if (status === TicketStatus.WAITING) {
    return "İşlem başladı, şu anda bekleme adımında tutuluyor.";
  }

  if (status === TicketStatus.APPROVED) {
    return approvalFlow?.steps.find((step) => step.state === "sirada")?.approverName
      ? `Talep ilgili kişiye ulaştı. Sıradaki kişi: ${approvalFlow.steps.find((step) => step.state === "sirada")?.approverName}.`
      : "Talep ilgili kişiye ulaştı ve aktif işleme hazır.";
  }

  return "Talep üzerinde aktif çalışma devam ediyor.";
}

function getCompletionDetail(status: TicketStatus) {
  if (status === TicketStatus.REJECTED) {
    return "Talep tamamlanmadan reddedildi.";
  }

  return "İş sonuçlandığında bu adım tamamlanmış görünecek.";
}

function getStepContainerClass(state: "done" | "current" | "pending") {
  if (state === "done") {
    return "relative overflow-hidden rounded-xl border border-emerald-300 bg-emerald-100/90 px-3 py-3 dark:border-emerald-700/25 dark:bg-emerald-700/12";
  }

  if (state === "current") {
    return "relative overflow-hidden rounded-xl border border-sky-300 bg-sky-100/90 px-3 py-3 shadow-[0_0_0_1px_rgba(2,132,199,0.06)] dark:border-sky-700/25 dark:bg-sky-700/12";
  }

  return "relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50/85 px-3 py-3 dark:border-border/60 dark:bg-background/80";
}

function StepIcon({ state }: { state: "done" | "current" | "pending" }) {
  if (state === "done") {
    return (
      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-700 text-white shadow-[0_0_0_6px_rgba(5,150,105,0.08)] dark:bg-emerald-600">
        <Check className="h-4 w-4" />
      </div>
    );
  }

  if (state === "current") {
    return (
      <motion.div
        animate={{ scale: [1, 1.08, 1], opacity: [0.92, 1, 0.92], boxShadow: ["0 0 0 0 rgba(2,132,199,0.15)", "0 0 0 10px rgba(2,132,199,0.04)", "0 0 0 0 rgba(2,132,199,0.15)"] }}
        transition={{ duration: 1.8, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-700 text-white dark:bg-sky-600"
      >
        <Clock3 className="h-4 w-4" />
      </motion.div>
    );
  }

  return (
    <div className="flex h-9 w-9 items-center justify-center rounded-full border border-border/70 bg-background text-muted-foreground">
      <Dot className="h-5 w-5" />
    </div>
  );
}

function StepStateLabel({ state }: { state: "done" | "current" | "pending" }) {
  if (state === "done") {
    return <span className="text-xs font-medium text-emerald-900 dark:text-emerald-100">Tamamlandı</span>;
  }

  if (state === "current") {
    return <span className="text-xs font-medium text-sky-900 dark:text-sky-100">Devam ediyor</span>;
  }

  return <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Sırada</span>;
}

function getStepToneLabel(state: "done" | "current" | "pending") {
  if (state === "done") return "tamam";
  if (state === "current") return "aktif";
  return "bekliyor";
}

function getPreviewSummary(status: TicketStatus, businessStatus: TicketBusinessStatus | null | undefined, activeStepTitle: string) {
  if (businessStatus === TicketBusinessStatus.WAITING_EXTERNAL) {
    return "Ana talep şu anda diğer birimlerden tamamlanacak alt talepleri bekliyor.";
  }

  if (status === TicketStatus.CLOSED) {
    return "Süreç kapandı. Talebin tüm ana adımları tamamlanmış durumda.";
  }

  if (status === TicketStatus.RESOLVED) {
    return "Çözüm tamamlandı. Son kapanış veya kullanıcı teyidi bekleniyor.";
  }

  if (status === TicketStatus.REJECTED) {
    return "Talep reddedildi. Süreç tamamlanmadan sonlandırıldı.";
  }

  return `Talep şu anda "${activeStepTitle}" aşamasında ilerliyor.`;
}

function MiniStat({ label, value, action }: { label: string; value: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-medium text-foreground">{value}</p>
      {action ? <div className="mt-3 flex justify-center">{action}</div> : null}
    </div>
  );
}
