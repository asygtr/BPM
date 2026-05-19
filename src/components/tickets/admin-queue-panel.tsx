"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  AssessmentAnswerType,
  AssessmentStatus,
  RequestClass,
  TicketBusinessStatus,
  TicketPriority,
  TicketRequestModel,
  TicketStatus,
} from "@prisma/client";
import { ArrowLeft, Clock3, ShieldCheck } from "lucide-react";
import { AnimatePresence } from "framer-motion";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  TicketPriorityBadge,
  TicketStatusBadge,
} from "@/components/tickets/ticket-badges";
import {
  AssessmentResponseForm,
  TicketApprovalForm,
  TicketHistoryItem,
  TicketUnitDelegationForm,
  TicketOwnershipActions,
  TicketOperationForm,
  TicketUpdateForm,
} from "@/components/tickets/ticket-forms";
import { TicketProcessPreview } from "@/components/tickets/ticket-process-preview";
import { MotionGroup, MotionItem } from "@/components/motion-system";
import { formatTimelineDate, getTicketEventSummary, getTicketEventTitle, type TicketTimelineEventInput } from "@/lib/ticket-timeline";
import { IncomingTicketFilter, type IncomingTicketFilterValue } from "@/components/tickets/incoming-ticket-filter";
import type { TicketOperationOption } from "@/lib/ticket-operation-options";

export type QueueTicket = {
  id: string;
  ticketNo: string;
  title: string;
  description?: string | null;
  requester: string;
  device: string;
  issueGroup: string;
  issueTemplate: string;
  issueTemplateId?: number | null;
  issueTemplateRequestClass?: RequestClass | null;
  leaveStatusSummary?: string | null;
  hedefSure?: {
    hedefLabel: string;
    hedefTarihiLabel: string;
    durumLabel: string;
    durumTon: "normal" | "uyari" | "kritik" | "tamam";
    metricLabel?: string;
  } | null;
  serviceTargets?: Array<{
    hedefLabel: string;
    hedefTarihiLabel: string;
    durumLabel: string;
    durumTon: "normal" | "uyari" | "kritik" | "tamam";
    metricLabel: string;
  }>;
  approvalFlow?: {
    currentLabel: string;
    steps: {
      label: string;
      approverName: string;
      state: "tamamlandi" | "sirada" | "bekliyor";
    }[];
  } | null;
  priority: TicketPriority;
  status: TicketStatus;
  createdAt: string;
  recentActivity: {
    id: string;
    note: string;
    actorName: string;
    createdAt: string;
  }[];
  updates: {
    id: string;
    body: string;
    authorName: string;
    createdAt: string;
    isInternal: boolean;
    canManage?: boolean;
  }[];
  timeline?: TicketTimelineEventInput[];
  canOperate?: boolean;
  canApprove?: boolean;
  canClaim?: boolean;
  canRelease?: boolean;
  canAssign?: boolean;
  canDelegate?: boolean;
  ownershipCooldownActive?: boolean;
  ownershipCooldownMessage?: string | null;
  assignableMembers?: Array<{
    id: string;
    fullName: string;
  }>;
  availableUnits?: Array<{
    id: string;
    name: string;
  }>;
  targetUnitName?: string | null;
  targetUnitId?: string | null;
  parentTicketId?: string | null;
  operationOptions?: TicketOperationOption[];
  requestModel?: TicketRequestModel | null;
  businessStatus?: TicketBusinessStatus | null;
  intakeEntries?: Array<{
    key: string;
    label: string;
    value: string;
  }>;
  relatedDocument?: {
    id: string;
    documentNo: string;
    title: string;
    templateLabel: string;
  } | null;
  relatedDocuments?: Array<{
    id: string;
    documentNo: string;
    title: string;
    templateLabel: string;
    relationType?: string | null;
  }>;
  assessments?: Array<{
    id: string;
    assessmentKey: string;
    title: string;
    status: AssessmentStatus;
    canSubmit?: boolean;
    configJson?: unknown;
    answers: Array<{
      id: string;
      questionKey: string;
      answerType: AssessmentAnswerType;
      valueBoolean?: boolean | null;
      valueText?: string | null;
      valueNumber?: string | null;
      valueJson?: unknown;
      answeredAt?: string | null;
    }>;
  }>;
  childTickets?: Array<{
    id: string;
    ticketNo: string;
    title: string;
    unitName?: string | null;
    status: TicketStatus;
    assigneeName?: string | null;
  }>;
  materials?: Array<{
    id: string;
    name: string;
    category: "CONSUMABLE" | "EQUIPMENT";
    quantity: string;
    unit: string;
    note?: string | null;
    addedByName: string;
    createdAt: string;
  }>;
  vehicleUsage?: {
    id: string;
    vehicleUsed: boolean;
    arventoNode?: string | null;
    arventoVehicleLabel?: string | null;
    usageDate?: string | null;
    entryAt?: string | null;
    exitAt?: string | null;
    vehicleStatusLastSeenAt?: string | null;
    note?: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  canManageMaterials?: boolean;
  canManageVehicleUsage?: boolean;
  attachments?: Array<{
    id: string;
    name: string;
    sizeLabel: string;
    createdAt: string;
  }>;
};

type QueueSummaryProps = {
  title: string;
  totalNew: number;
  urgent: number;
};

type AdminQueueFilter = "ALL" | "APPROVED" | "IN_PROGRESS" | "WAITING" | "CLOSED" | "URGENT";

type AssignedTicketsPanelProps = {
  title: string;
  tickets?: QueueTicket[];
  sections?: TicketListEntry[];
  emptyMessage: string;
  basePath: string;
  selectedTicketId?: string | null;
  showItActions?: boolean;
  showApprovalActions?: boolean;
  variant?: "incoming" | "outgoing";
  incomingFilterValue?: IncomingTicketFilterValue;
};

type TicketListEntry = {
  label: string;
  description?: string;
  tickets: QueueTicket[];
};

const statusOrder: TicketStatus[] = [
  TicketStatus.APPROVED,
  TicketStatus.NEW,
  TicketStatus.IN_PROGRESS,
  TicketStatus.WAITING,
  TicketStatus.RESOLVED,
  TicketStatus.CLOSED,
  TicketStatus.REJECTED,
];

const statusSectionTitles: Record<TicketStatus, string> = {
  [TicketStatus.NEW]: "Yeni Kayıtlar",
  [TicketStatus.ON_APPROVAL]: "Onay Bekleyenler",
  [TicketStatus.APPROVED]: "Onaydan Geçenler",
  [TicketStatus.IN_PROGRESS]: "İşlemde",
  [TicketStatus.WAITING]: "Beklemede",
  [TicketStatus.RESOLVED]: "Tamamlananlar",
  [TicketStatus.REJECTED]: "Reddedildi",
  [TicketStatus.CLOSED]: "Kapalı",
};

export function QueueSummary({ title, totalNew, urgent }: QueueSummaryProps) {
  return (
    <div className="hero-panel p-6">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/12 bg-primary text-primary-foreground shadow-[var(--shadow-xs)]">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{title}</p>
          <p className="mt-1 text-2xl font-semibold tracking-[-0.03em] text-foreground">
            {totalNew} talep {urgent > 0 && <span className="text-rose-700">({urgent} acil)</span>}
          </p>
        </div>
      </div>
    </div>
  );
}

export function AdminQueuePanel({
  tickets,
  activeFilter,
  selectedTicketId,
}: {
  tickets: QueueTicket[];
  activeFilter: AdminQueueFilter;
  selectedTicketId?: string | null;
}) {
  const filteredTickets = tickets.filter((ticket) => {
    if (activeFilter === "ALL") return true;
    if (activeFilter === "URGENT") return ticket.priority === TicketPriority.URGENT;
    return ticket.status === activeFilter;
  });

  const statusCounts = {
    all: tickets.length,
    approved: tickets.filter((t) => t.status === TicketStatus.APPROVED).length,
    inProgress: tickets.filter((t) => t.status === TicketStatus.IN_PROGRESS).length,
    waiting: tickets.filter((t) => t.status === TicketStatus.WAITING).length,
    resolved: tickets.filter((t) => t.status === TicketStatus.RESOLVED).length,
    closed: tickets.filter((t) => t.status === TicketStatus.CLOSED).length,
    urgent: tickets.filter((t) => t.priority === TicketPriority.URGENT).length,
  };

  const sections = statusOrder
    .map((status) => ({
      label: statusSectionTitles[status],
      description: `${filteredTickets.filter((ticket) => ticket.status === status).length} kayıt`,
      tickets: filteredTickets.filter((ticket) => ticket.status === status),
    }))
    .filter((group) => group.tickets.length > 0);

  return (
    <Card id="queue" className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
      <CardHeader className="space-y-3">
        <Badge className="w-fit border-[hsl(var(--color-accent)/0.4)] bg-[hsl(var(--color-accent)/0.25)] text-foreground/80">İş Akışı</Badge>
        <CardTitle className="text-2xl">Atanmış kayıtlar</CardTitle>
        <div className="flex flex-wrap gap-2">
          <FilterChip label="Tümü" value={statusCounts.all} href="/?queue=ALL#queue" active={activeFilter === "ALL"} />
          <FilterChip label="Onaylı" value={statusCounts.approved} href="/?queue=APPROVED#queue" active={activeFilter === "APPROVED"} />
          <FilterChip label="İşlemde" value={statusCounts.inProgress} href="/?queue=IN_PROGRESS#queue" active={activeFilter === "IN_PROGRESS"} />
          <FilterChip label="Beklemede" value={statusCounts.waiting} href="/?queue=WAITING#queue" active={activeFilter === "WAITING"} />
          <FilterChip label="Kapalı" value={statusCounts.closed} href="/?queue=CLOSED#queue" active={activeFilter === "CLOSED"} />
          <FilterChip label="Acil" value={statusCounts.urgent} href="/?queue=URGENT#queue" active={activeFilter === "URGENT"} />
        </div>
        <MotionGroup className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <MetricPill label="Onaylı" value={statusCounts.approved} active={activeFilter === "APPROVED"} />
          <MetricPill label="İşlemde" value={statusCounts.inProgress} active={activeFilter === "IN_PROGRESS"} />
          <MetricPill label="Beklemede" value={statusCounts.waiting} active={activeFilter === "WAITING"} />
          <MetricPill label="Tamamlanan" value={statusCounts.resolved} />
          <MetricPill label="Kapalı" value={statusCounts.closed} active={activeFilter === "CLOSED"} />
          <MetricPill label="Acil" value={statusCounts.urgent} tone="danger" active={activeFilter === "URGENT"} />
        </MotionGroup>
      </CardHeader>
      <CardContent>
        <TicketWorkspace
          sections={sections}
          emptyMessage="Seçili filtrede talep yok."
          basePath={activeFilter === "ALL" ? "/" : `/?queue=${activeFilter}`}
          selectedTicketId={selectedTicketId}
          showItActions
        />
      </CardContent>
    </Card>
  );
}

export function AssignedTicketsPanel({
  title,
  tickets,
  sections,
  emptyMessage,
  basePath,
  selectedTicketId,
  showItActions = false,
  showApprovalActions = false,
  variant = "incoming",
  incomingFilterValue,
}: AssignedTicketsPanelProps) {
  const isDetailView = Boolean(selectedTicketId);

  return (
    <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
      {!isDetailView ? (
        <CardHeader className="space-y-3">
          <Badge className="w-fit border-[hsl(var(--color-accent)/0.4)] bg-[hsl(var(--color-accent)/0.25)] text-foreground/80">
            {variant === "incoming" ? "Çalışma alanı" : "Takip alanı"}
          </Badge>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <CardTitle className="text-2xl">{title}</CardTitle>
            {variant === "incoming" && incomingFilterValue ? <IncomingTicketFilter value={incomingFilterValue} /> : null}
          </div>
        </CardHeader>
      ) : null}
      <CardContent>
        <TicketWorkspace
          sections={sections ?? [{ label: "Kayıt listesi", description: `${tickets?.length ?? 0} talep`, tickets: tickets ?? [] }]}
          emptyMessage={emptyMessage}
          basePath={basePath}
          selectedTicketId={selectedTicketId}
          showItActions={showItActions}
          showApprovalActions={showApprovalActions}
        />
      </CardContent>
    </Card>
  );
}

export function UnitManagerQueuePanel({
  tickets,
  selectedTicketId,
}: {
  tickets: QueueTicket[];
  selectedTicketId?: string | null;
}) {
  const urgentCount = tickets.filter((ticket) => ticket.priority === TicketPriority.URGENT).length;

  return (
    <Card id="unit-queue" className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
      <CardHeader className="space-y-3">
        <Badge className="w-fit border-[hsl(var(--color-accent)/0.4)] bg-[hsl(var(--color-accent)/0.25)] text-foreground/80">Onay Akışı</Badge>
        <CardTitle className="text-2xl">Onay bekleyen kayıtlar</CardTitle>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge className="border border-border bg-card text-foreground">{tickets.length} toplam</Badge>
          <Badge className="border-rose-700/12 bg-rose-600/12 text-rose-800 dark:text-rose-200">{urgentCount} acil</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <TicketWorkspace
          sections={[{ label: "Onay listesi", description: `${tickets.length} kayıt`, tickets }]}
          emptyMessage="Onay bekleyen talep yok."
          basePath="/"
          selectedTicketId={selectedTicketId}
          showApprovalActions
        />
      </CardContent>
    </Card>
  );
}

function TicketWorkspace({
  sections,
  emptyMessage,
  basePath,
  selectedTicketId,
  showItActions = false,
  showApprovalActions = false,
}: {
  sections: TicketListEntry[];
  emptyMessage: string;
  basePath: string;
  selectedTicketId?: string | null;
  showItActions?: boolean;
  showApprovalActions?: boolean;
}) {
  const allTickets = React.useMemo(() => sections.flatMap((section) => section.tickets), [sections]);
  const selectedTicket =
    selectedTicketId && allTickets.some((ticket) => ticket.id === selectedTicketId)
      ? allTickets.find((ticket) => ticket.id === selectedTicketId) ?? null
      : null;

  if (allTickets.length === 0) {
    return <div className="rounded-3xl border border-dashed border-border px-5 py-10 text-center text-muted-foreground">{emptyMessage}</div>;
  }

  if (selectedTicket) {
    return (
      <TicketDetailPanel
        ticket={selectedTicket}
        basePath={basePath}
        showItActions={showItActions}
        showApprovalActions={showApprovalActions}
      />
    );
  }

  return (
    <MotionGroup className="space-y-4">
      {sections.map((section) => (
        <MotionItem key={section.label} className="space-y-3">
          <div className="flex items-center justify-between rounded-t-2xl border border-border/70 bg-[hsl(var(--surface-2))] px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-foreground">{section.label}</p>
              {section.description ? <p className="text-xs text-muted-foreground">{section.description}</p> : null}
            </div>
            <Badge className="border border-border bg-card text-foreground">{section.tickets.length}</Badge>
          </div>
          <div className="overflow-hidden rounded-b-2xl border border-t-0 border-border/70 bg-[hsl(var(--surface-1))]">
            <div className="grid grid-cols-[140px_minmax(0,1.4fr)_130px_120px] gap-3 border-b border-border/70 bg-[hsl(var(--surface-2))] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              <span>Kayıt No</span>
              <span>İş</span>
              <span>Durum</span>
              <span>Tarih</span>
            </div>
            {section.tickets.map((ticket) => (
              <TicketListButton
                key={ticket.id}
                ticket={ticket}
                href={`${basePath}${basePath.includes("?") ? "&" : "?"}ticket=${ticket.id}`}
              />
            ))}
          </div>
        </MotionItem>
      ))}
    </MotionGroup>
  );
}

function TicketListButton({
  ticket,
  href,
}: {
  ticket: QueueTicket;
  href: string;
}) {
  return (
    <motion.div whileHover={{ x: 2 }} transition={{ duration: 0.14, ease: "easeOut" }}>
      <Link
      href={href}
      className="row-hover grid w-full grid-cols-[140px_minmax(0,1.4fr)_130px_120px] gap-3 border-b border-border/70 px-4 py-3 text-left"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-foreground">{ticket.ticketNo}</p>
        <p className="mt-1 text-xs text-muted-foreground">{ticket.issueGroup}</p>
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground">{ticket.title}</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {ticket.hedefSure?.durumLabel ?? `${ticket.requester} • ${ticket.device}`}
        </p>
      </div>
      <div className="flex min-w-0 flex-col items-start gap-1">
        <TicketStatusBadge status={ticket.status} />
        <TicketPriorityBadge priority={ticket.priority} />
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Clock3 className="h-3.5 w-3.5" />
        <span>{ticket.createdAt}</span>
      </div>
      </Link>
    </motion.div>
  );
}

function TicketDetailPanel({
  ticket,
  basePath,
  showItActions,
  showApprovalActions,
}: {
  ticket: QueueTicket;
  basePath: string;
  showItActions: boolean;
  showApprovalActions: boolean;
}) {
  return (
    <MotionGroup className="space-y-4">
      <div className="flex items-center gap-3 pt-1">
        <Link
          href={basePath}
          className="focus-ring motion-chip inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface-1))] px-4 py-2 text-sm font-medium text-foreground shadow-[var(--shadow-xs)] transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:border-[hsl(var(--border-strong))] hover:bg-[hsl(var(--surface-hover))] hover:shadow-[var(--shadow-sm)] active:scale-[0.985]"
        >
          <ArrowLeft className="h-4 w-4" />
          Kayıt listesine dön
        </Link>
      </div>

      <MotionItem className="surface-1 rounded-[var(--radius-xl)] p-6">
        <div className="hero-panel rounded-[28px] p-5 md:p-6">
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-5">
              <div className="flex flex-col gap-4 border-b border-border/70 pb-4">
                <div>
                  <p className="text-3xl font-semibold tracking-[-0.03em] text-foreground">{ticket.title}</p>
                  <p className="mt-2 text-sm text-muted-foreground">{ticket.requester} • {ticket.device} • {ticket.createdAt}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="border border-border bg-card text-foreground">{ticket.ticketNo}</Badge>
                  <TicketPriorityBadge priority={ticket.priority} />
                  <TicketStatusBadge status={ticket.status} />
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <SummaryStat label="Talep sahibi" value={ticket.requester} />
                <SummaryStat label="Cihaz" value={ticket.device} />
                <SummaryStat label="Grup" value={ticket.issueGroup} />
                <SummaryStat label="Tip" value={ticket.issueTemplate} />
                {ticket.requestModel ? <SummaryStat label="Talep modeli" value={getRequestModelLabel(ticket.requestModel)} /> : null}
                {ticket.businessStatus ? <SummaryStat label="İş durumu" value={getBusinessStatusLabel(ticket.businessStatus)} /> : null}
                {ticket.hedefSure ? <SummaryStat label="Hedef süre" value={`${ticket.hedefSure.hedefLabel} • ${ticket.hedefSure.hedefTarihiLabel}`} /> : null}
                {ticket.hedefSure ? <SummaryStat label="Süre durumu" value={ticket.hedefSure.durumLabel} tone={ticket.hedefSure.durumTon} /> : null}
                {ticket.leaveStatusSummary ? <SummaryStat label="İzin durumu" value={ticket.leaveStatusSummary} /> : null}
              </div>

              <div className="rounded-2xl border border-border/70 bg-card/80 px-4 py-4 shadow-[var(--shadow-xs)]">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Talep detayı</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground">{ticket.description?.trim() || "Bu kayıt için girilmiş açıklama yok."}</p>
              </div>

              {(ticket.relatedDocuments?.length || ticket.relatedDocument) ? (
                <div className="rounded-2xl border border-border/70 bg-card/80 px-4 py-4 shadow-[var(--shadow-xs)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Bağlı evraklar</p>
                  <div className="mt-3 space-y-3">
                    {(ticket.relatedDocuments?.length ? ticket.relatedDocuments : ticket.relatedDocument ? [ticket.relatedDocument] : []).map((document) => {
                      const relationType = "relationType" in document && typeof document.relationType === "string" ? document.relationType : null;

                      return (
                        <div key={document.id} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                          <p className="text-sm font-medium text-foreground">{document.documentNo} - {document.title}</p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {document.templateLabel}
                            {relationType ? ` • ${getDocumentRelationLabel(relationType)}` : ""}
                          </p>
                          <div className="mt-3">
                            <Link href={`/documents/${document.id}`} target="_blank">
                              <Button type="button" variant="outline" size="sm">Belgeyi görüntüle</Button>
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            <div>
              <TicketProcessPreview status={ticket.status} businessStatus={ticket.businessStatus} approvalFlow={ticket.approvalFlow} compact />
            </div>
          </div>

          {ticket.canClaim || ticket.canRelease || ticket.canAssign ? (
            <div className="mt-5 border-t border-border/70 pt-5">
              <TicketOwnershipActions
                ticketId={ticket.id}
                canClaim={ticket.canClaim}
                canRelease={ticket.canRelease}
                canAssign={ticket.canAssign}
                assignableMembers={ticket.assignableMembers}
                ownershipCooldownActive={ticket.ownershipCooldownActive}
                ownershipCooldownMessage={ticket.ownershipCooldownMessage}
                variant="embedded"
              />
            </div>
          ) : null}
        </div>

        {ticket.approvalFlow ? (
          <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Onay akışı</p>
            <p className="mt-2 text-sm font-medium text-foreground">{ticket.approvalFlow.currentLabel}</p>
            <div className="mt-3 space-y-2">
              {ticket.approvalFlow.steps.map((step, index) => (
                <div key={`${step.label}-${step.approverName}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/80 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">{step.label}</p>
                    <p className="text-xs text-muted-foreground">{step.approverName}</p>
                  </div>
                  <Badge className={getApprovalStateBadgeClass(step.state)}>{getApprovalStateLabel(step.state)}</Badge>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {ticket.serviceTargets?.length ? (
          <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Hizmet hedefleri</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {ticket.serviceTargets.map((target) => (
                <SummaryStat
                  key={`${target.metricLabel}-${target.hedefTarihiLabel}`}
                  label={target.metricLabel}
                  value={`${target.durumLabel} • ${target.hedefLabel} • ${target.hedefTarihiLabel}`}
                  tone={target.durumTon}
                />
              ))}
            </div>
          </div>
        ) : null}

        {ticket.assessments?.length ? (
          <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Keşif ve değerlendirme</p>
            <div className="mt-3 space-y-4">
              {ticket.assessments.map((assessment) => (
                <div key={assessment.id} className="rounded-2xl border border-border/60 bg-background/80 px-4 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-foreground">{assessment.title}</p>
                      <p className="text-xs text-muted-foreground">{humanizeToken(assessment.assessmentKey)}</p>
                    </div>
                    <Badge className={getAssessmentStatusBadgeClass(assessment.status)}>{getAssessmentStatusLabel(assessment.status)}</Badge>
                  </div>
                  {assessment.answers.length > 0 ? (
                    <div className="mt-3 space-y-2 rounded-xl border border-border/60 bg-card/70 px-3 py-3">
                      {assessment.answers.map((answer) => (
                        <div key={answer.id} className="flex flex-col gap-1 border-b border-border/50 pb-2 last:border-b-0 last:pb-0">
                          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                            {humanizeToken(answer.questionKey)}
                          </p>
                          <p className="text-sm text-foreground">{formatAssessmentAnswer(answer)}</p>
                          {answer.answeredAt ? <p className="text-xs text-muted-foreground">{answer.answeredAt}</p> : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-sm text-muted-foreground">Henüz cevap girilmemiş.</p>
                  )}
                  {assessment.canSubmit ? <div className="mt-4"><AssessmentResponseForm assessment={assessment} /></div> : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {ticket.childTickets?.length ? (
          <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Alt talepler</p>
            <div className="mt-3 space-y-3">
              {ticket.childTickets.map((childTicket) => (
                <div key={childTicket.id} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-foreground">{childTicket.ticketNo} - {childTicket.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {childTicket.unitName ? `${childTicket.unitName} birimi` : "Birim bilgisi yok"}
                        {childTicket.assigneeName ? ` • Sorumlu: ${childTicket.assigneeName}` : ""}
                      </p>
                    </div>
                    <TicketStatusBadge status={childTicket.status} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {ticket.attachments?.length ? (
          <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Dosya ekleri</p>
            <div className="mt-3 space-y-3">
              {ticket.attachments.map((attachment) => (
                <div key={attachment.id} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                  <p className="text-sm font-medium text-foreground">{attachment.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{attachment.sizeLabel} • {attachment.createdAt}</p>
                  <div className="mt-3">
                    <Link href={`/api/ticket-attachments/${attachment.id}`} target="_blank">
                      <Button type="button" variant="outline" size="sm">Dosyayı indir</Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {ticket.materials?.length ? (
          <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Malzeme kullanımı</p>
            <div className="mt-3 space-y-3">
              {ticket.materials.map((material) => (
                <div key={material.id} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                  <p className="text-sm font-medium text-foreground">{material.name}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {material.quantity} {material.unit} • {material.category === "CONSUMABLE" ? "Sarf" : "Ekipman"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{material.addedByName} • {material.createdAt}</p>
                  {material.note ? <p className="mt-2 text-sm text-foreground">{material.note}</p> : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {ticket.vehicleUsage ? (
          <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Araç kullanımı</p>
            <div className="mt-3 rounded-xl border border-border/60 bg-background/80 px-3 py-3">
              <p className="text-sm font-medium text-foreground">Araç kullanıldı: {ticket.vehicleUsage.vehicleUsed ? "Evet" : "Hayır"}</p>
              {ticket.vehicleUsage.arventoVehicleLabel ? (
                <p className="mt-1 text-sm text-muted-foreground">Araç: {ticket.vehicleUsage.arventoVehicleLabel}</p>
              ) : null}
              {ticket.vehicleUsage.entryAt ? (
                <p className="mt-1 text-sm text-muted-foreground">Giriş saati: {ticket.vehicleUsage.entryAt}</p>
              ) : null}
              {ticket.vehicleUsage.exitAt ? (
                <p className="mt-1 text-sm text-muted-foreground">Çıkış saati: {ticket.vehicleUsage.exitAt}</p>
              ) : null}
              {ticket.vehicleUsage.note ? <p className="mt-2 text-sm text-foreground">{ticket.vehicleUsage.note}</p> : null}
            </div>
          </div>
        ) : null}

        {ticket.intakeEntries?.length ? (
          <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">İlk ihtiyaç girdileri</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {ticket.intakeEntries.map((entry) => (
                <div key={entry.key} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{entry.label}</p>
                  <p className="mt-2 text-sm text-foreground">{entry.value}</p>
                </div>
              ))}
            </div>
          </div>
        ) : null}

      </MotionItem>

      {showApprovalActions && ticket.canApprove !== false ? <TicketApprovalForm ticketId={ticket.id} /> : null}
      <TicketUnitDelegationForm
        ticketId={ticket.id}
        canDelegate={ticket.canDelegate}
        availableUnits={ticket.availableUnits}
      />
      {showItActions && ticket.canOperate !== false ? (
        <TicketOperationForm
          ticketId={ticket.id}
          status={ticket.status}
          operationOptions={ticket.operationOptions ?? []}
          materials={ticket.materials ?? []}
          vehicleUsage={ticket.vehicleUsage ?? null}
          canManageMaterials={ticket.canManageMaterials ?? false}
        />
      ) : null}

      <MotionGroup className="space-y-4">
        <MotionItem>
          <Card className="surface-1 border-border/70">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Kayıt geçmişi</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {ticket.updates.length === 0 ? (
              <p className="text-sm text-muted-foreground">Henüz kayıtlı güncelleme yok.</p>
            ) : (
              ticket.updates.map((update) => (
                <TicketHistoryItem key={update.id} update={update} />
              ))
            )}
          </CardContent>
          </Card>
        </MotionItem>

        <MotionItem>
          <CollapsiblePanel title="Süreç zaman çizelgesi">
            {ticket.timeline?.length ? (
              ticket.timeline.map((event, index) => (
                <div key={`${event.type}-${event.createdAt}-${index}`} className="interactive-panel motion-card rounded-2xl border border-border/70 bg-background/80 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">{getTicketEventTitle(event)}</p>
                    <p className="text-xs text-muted-foreground">{formatTimelineDate(event.createdAt)}</p>
                  </div>
                  <p className="mt-2 text-sm text-foreground">{getTicketEventSummary(event)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{event.actorName ?? "Sistem"}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">Henüz süreç hareketi yok.</p>
            )}
          </CollapsiblePanel>
        </MotionItem>

        <MotionItem>
          <CollapsiblePanel title="Son hareketler">
            {ticket.recentActivity.length === 0 ? (
              <p className="text-sm text-muted-foreground">Henüz görünür hareket yok.</p>
            ) : (
              ticket.recentActivity.map((activity) => (
                <div key={activity.id} className="interactive-panel motion-card rounded-2xl border border-border/70 bg-background/80 px-4 py-3">
                  <p className="text-sm font-medium text-foreground">{activity.note}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{activity.actorName} • {activity.createdAt}</p>
                </div>
              ))
            )}
          </CollapsiblePanel>
        </MotionItem>

        {!showItActions ? <TicketUpdateForm ticketId={ticket.id} /> : null}
      </MotionGroup>
    </MotionGroup>
  );
}

function getDocumentRelationLabel(value: string) {
  return (
    {
      PRIMARY: "Ana evrak",
      ATTACHMENT: "Ek evrak",
      GENERATED: "Üretilen evrak",
    }[value] ?? value
  );
}

function getApprovalStateLabel(state: "tamamlandi" | "sirada" | "bekliyor") {
  if (state === "tamamlandi") return "Tamamlandı";
  if (state === "sirada") return "Sırada";
  return "Bekliyor";
}

function CollapsiblePanel({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const panelId = React.useId();

  return (
    <Card className="surface-1 border-border/70">
      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
        <CardTitle className="text-lg">{title}</CardTitle>
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={open ? `${title} bölümünü daralt` : `${title} bölümünü genişlet`}
          className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/70 bg-background/80 text-muted-foreground transition-[background-color,color,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:bg-[hsl(var(--surface-hover))] hover:text-foreground"
        >
          <motion.span
            animate={{ rotate: open ? 180 : 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="inline-flex"
          >
            <ArrowLeft className="h-4 w-4 rotate-[-90deg]" />
          </motion.span>
        </button>
      </CardHeader>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <CardContent className="space-y-3 pt-0">{children}</CardContent>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </Card>
  );
}

function getApprovalStateBadgeClass(state: "tamamlandi" | "sirada" | "bekliyor") {
  if (state === "tamamlandi") {
    return "border border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700/30 dark:bg-emerald-700/20 dark:text-emerald-100";
  }

  if (state === "sirada") {
    return "border border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/30 dark:bg-amber-700/20 dark:text-amber-100";
  }

  return "border border-border bg-card text-foreground";
}

function SummaryStat({
  label,
  value,
  tone = "normal",
}: {
  label: string;
  value: string;
  tone?: "normal" | "uyari" | "kritik" | "tamam";
}) {
  const toneClass =
    tone === "kritik"
      ? "text-rose-800 dark:text-rose-200"
      : tone === "uyari"
        ? "text-amber-800 dark:text-amber-200"
        : tone === "tamam"
          ? "text-emerald-800 dark:text-emerald-200"
          : "text-foreground";

  return (
    <div className="motion-card rounded-2xl border border-border/70 bg-card/75 px-4 py-4 shadow-[var(--shadow-xs)]">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className={`mt-2 text-sm font-medium ${toneClass}`}>{value}</p>
    </div>
  );
}

function MetricPill({
  label,
  value,
  tone = "default",
  active = false,
}: {
  label: string;
  value: number;
  tone?: "default" | "danger";
  active?: boolean;
}) {
  return (
    <MotionItem
      className={
        tone === "danger"
          ? active
            ? "motion-card rounded-xl border border-rose-700/20 bg-rose-600/12 px-3 py-3"
            : "motion-card rounded-xl border border-rose-700/10 bg-rose-600/8 px-3 py-3"
          : active
            ? "motion-card rounded-xl border border-primary/25 bg-primary/12 px-3 py-3"
            : "motion-card rounded-xl border border-border bg-background px-3 py-3"
      }
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      <p className={tone === "danger" ? "text-sm font-semibold text-rose-700" : "text-sm font-semibold text-foreground"}>{value}</p>
    </MotionItem>
  );
}

function FilterChip({
  label,
  value,
  href,
  active,
}: {
  label: string;
  value: number;
  href: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={
        active
          ? "motion-chip rounded-full border border-primary/25 bg-primary px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-foreground"
          : "motion-chip rounded-full border border-border bg-background px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground hover:border-primary/40 hover:text-foreground"
      }
    >
      {label} ({value})
    </Link>
  );
}

function getRequestModelLabel(requestModel: TicketRequestModel) {
  if (requestModel === TicketRequestModel.DYNAMIC) {
    return "Dinamik workflow";
  }

  return "Klasik akış";
}

function getBusinessStatusLabel(status: TicketBusinessStatus) {
  if (status === TicketBusinessStatus.IN_DISCOVERY) return "Keşif aşamasında";
  if (status === TicketBusinessStatus.IN_EXECUTION) return "Operasyon yürütülüyor";
  if (status === TicketBusinessStatus.WAITING_EXTERNAL) return "Diğer birimlerden bilgi bekleniyor";
  if (status === TicketBusinessStatus.COMPLETED) return "Tamamlandı";
  if (status === TicketBusinessStatus.CANCELLED) return "İptal edildi";
  return "Açık";
}

function getAssessmentStatusLabel(status: AssessmentStatus) {
  if (status === AssessmentStatus.COMPLETED) return "Tamamlandı";
  if (status === AssessmentStatus.IN_PROGRESS) return "Devam ediyor";
  if (status === AssessmentStatus.CANCELLED) return "İptal";
  return "Bekliyor";
}

function getAssessmentStatusBadgeClass(status: AssessmentStatus) {
  if (status === AssessmentStatus.COMPLETED) {
    return "border border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700/30 dark:bg-emerald-700/20 dark:text-emerald-100";
  }

  if (status === AssessmentStatus.IN_PROGRESS) {
    return "border border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/30 dark:bg-amber-700/20 dark:text-amber-100";
  }

  if (status === AssessmentStatus.CANCELLED) {
    return "border border-rose-300 bg-rose-100 text-rose-900 dark:border-rose-700/30 dark:bg-rose-700/20 dark:text-rose-100";
  }

  return "border border-border bg-card text-foreground";
}

function formatAssessmentAnswer(answer: NonNullable<QueueTicket["assessments"]>[number]["answers"][number]) {
  if (answer.answerType === AssessmentAnswerType.BOOLEAN) {
    return answer.valueBoolean ? "Evet" : "Hayır";
  }

  if (answer.answerType === AssessmentAnswerType.NUMBER) {
    return answer.valueNumber ?? "-";
  }

  if (answer.answerType === AssessmentAnswerType.JSON) {
    return answer.valueJson ? JSON.stringify(answer.valueJson) : "-";
  }

  return answer.valueText?.trim() || "-";
}

function humanizeToken(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (letter) => letter.toLocaleUpperCase("tr-TR"));
}
