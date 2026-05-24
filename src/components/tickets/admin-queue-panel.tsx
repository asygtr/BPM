"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  TicketPriority,
  TicketStatus,
} from "@prisma/client";
import { Clock3, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  TicketPriorityBadge,
  TicketStatusBadge,
} from "@/components/tickets/ticket-badges";
import { ExecutionTicketDetailPanel } from "@/components/tickets/workspace/execution-ticket-detail-panel";
import type { QueueTicket } from "@/components/tickets/workspace/types";
import { MotionGroup, MotionItem } from "@/components/motion-system";
import { IncomingTicketFilter, type IncomingTicketFilterValue } from "@/components/tickets/incoming-ticket-filter";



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
      <ExecutionTicketDetailPanel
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
