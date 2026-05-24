"use client";

import * as React from "react";
import { TicketBusinessStatus, TicketPriority, TicketStatus } from "@prisma/client";
import { ArrowLeft, Clock3, RotateCcw } from "lucide-react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Select } from "@/components/ui/select";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  TicketPriorityBadge,
  TicketStatusBadge,
} from "@/components/tickets/ticket-badges";
import { RequesterTicketActions, TicketHistoryItem } from "@/components/tickets/ticket-forms";
import { TicketProcessPreview } from "@/components/tickets/ticket-process-preview";
import { formatTimelineDate, getTicketEventSummary, getTicketEventTitle, type TicketTimelineEventInput } from "@/lib/ticket-timeline";
import { reopenTicketByRequesterFormAction } from "@/app/actions/tickets";

type OutgoingTicketFilterValue = "ALL" | "NEW" | "ON_APPROVAL" | "IN_PROGRESS" | "WAITING" | "RESOLVED" | "CLOSED" | "REJECTED";

export type TicketListRow = {
  id: string;
  ticketNo: string;
  createdAt: Date;
  title: string;
  description: string | null;
  status: TicketStatus;
  priority: TicketPriority;
  assignee?: string | null;
  issueGroup?: string | null;
  issueTemplate?: string | null;
  leaveStatusSummary?: string | null;
  businessStatus?: TicketBusinessStatus | null;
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
  attachments?: Array<{
    id: string;
    name: string;
    sizeLabel: string;
    createdAt: string;
  }>;
  approvalFlow?: {
    currentLabel: string;
    steps: {
      label: string;
      approverName: string;
      state: "tamamlandi" | "sirada" | "bekliyor";
    }[];
  } | null;
  updates: {
    id: string;
    body: string;
    authorName: string;
    createdAt: Date;
    isInternal: boolean;
    canManage?: boolean;
  }[];
  timeline?: TicketTimelineEventInput[];
  canReopen?: boolean;
  canWithdraw?: boolean;
  canDelete?: boolean;
};

function formatTicketDate(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  }).format(date);
}

function OutgoingTicketFilter({ value }: { value: OutgoingTicketFilterValue }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <div className="flex items-center gap-3">
      <label htmlFor="outgoing-ticket-filter" className="text-sm font-medium text-foreground">
        Durum filtresi
      </label>
      <Select
        id="outgoing-ticket-filter"
        value={value}
        onChange={(event) => {
          const params = new URLSearchParams(searchParams.toString());
          params.delete("ticket");
          if (event.target.value === "ALL") {
            params.delete("filter");
          } else {
            params.set("filter", event.target.value);
          }
          const query = params.toString();
          router.push(query ? `${pathname}?${query}` : pathname);
        }}
        className="min-w-[200px]"
      >
        <option value="ALL">Tüm kayıtlar</option>
        <option value="NEW">Yeni</option>
        <option value="ON_APPROVAL">Onay bekliyor</option>
        <option value="IN_PROGRESS">İşlemde</option>
        <option value="WAITING">Beklemede</option>
        <option value="RESOLVED">Tamamlandı</option>
        <option value="CLOSED">Kapalı</option>
        <option value="REJECTED">Reddedildi</option>
      </Select>
    </div>
  );
}

export function TicketListTable({
  title,
  rows,
  emptyMessage,
  assigneeLabel = "Kimde",
  basePath,
  selectedTicketId,
  variant = "outgoing",
  filterValue,
}: {
  title: string;
  rows: TicketListRow[];
  emptyMessage: string;
  assigneeLabel?: string;
  basePath: string;
  selectedTicketId?: string | null;
  variant?: "incoming" | "outgoing";
  filterValue?: OutgoingTicketFilterValue;
}) {
  const activeFilter = filterValue ?? "ALL";
  const filteredRows = activeFilter === "ALL" ? rows : rows.filter((row) => row.status === activeFilter);

  const groupedRows = [
    { label: "Yeni", rows: filteredRows.filter((row) => row.status === "NEW" || row.status === "ON_APPROVAL") },
    { label: "İşlemde", rows: filteredRows.filter((row) => row.status === "APPROVED" || row.status === "IN_PROGRESS") },
    { label: "Bekleyen", rows: filteredRows.filter((row) => row.status === "WAITING" || row.status === "RESOLVED") },
    { label: "Kapanan", rows: filteredRows.filter((row) => row.status === "REJECTED" || row.status === "CLOSED") },
  ].filter((group) => group.rows.length > 0);

  if (rows.length === 0) {
    return (
      <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
        <CardHeader className="pb-3">
          <CardTitle className="text-2xl">{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-3xl border border-dashed border-border px-5 py-10 text-center text-muted-foreground">
            {emptyMessage}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
      <CardHeader className="space-y-3">
        <Badge className="w-fit border-[hsl(var(--color-accent)/0.4)] bg-[hsl(var(--color-accent)/0.25)] text-foreground/80">
          {variant === "outgoing" ? "Takip alanı" : "Çalışma alanı"}
        </Badge>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <CardTitle className="text-2xl">{title}</CardTitle>
          <OutgoingTicketFilter value={activeFilter} />
        </div>
      </CardHeader>
      <CardContent>
        <TicketRequesterWorkspace
          groups={groupedRows}
          assigneeLabel={assigneeLabel}
          basePath={basePath}
          selectedTicketId={selectedTicketId}
        />
      </CardContent>
    </Card>
  );
}

function TicketRequesterWorkspace({
  groups,
  assigneeLabel,
  basePath,
  selectedTicketId,
}: {
  groups: { label: string; rows: TicketListRow[] }[];
  assigneeLabel: string;
  basePath: string;
  selectedTicketId?: string | null;
}) {
  const allRows = groups.flatMap((group) => group.rows);
  const selectedRow =
    selectedTicketId && allRows.some((row) => row.id === selectedTicketId)
      ? allRows.find((row) => row.id === selectedTicketId) ?? null
      : null;

  if (selectedRow) {
    return (
      <section className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <Link
            href={basePath}
            className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface-1))] px-4 py-2 text-sm font-medium text-foreground shadow-[var(--shadow-xs)] transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:border-[hsl(var(--border-strong))] hover:bg-[hsl(var(--surface-hover))] hover:shadow-[var(--shadow-sm)] active:scale-[0.985]"
          >
            <ArrowLeft className="h-4 w-4" />
            Kayıt listesine dön
          </Link>
        </div>

        <div className="surface-1 rounded-[var(--radius-xl)] p-6">
          <div className="hero-panel rounded-[28px] p-5 md:p-6">
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
              <div className="space-y-5">
                <div className="flex flex-col gap-4 border-b border-border/70 pb-4">
                  <div>
                    <p className="text-3xl font-semibold tracking-[-0.03em] text-foreground">{selectedRow.title}</p>
                    <p className="mt-2 text-sm text-muted-foreground">{formatTicketDate(selectedRow.createdAt)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="border border-border bg-card text-foreground">{selectedRow.ticketNo}</Badge>
                    <TicketPriorityBadge priority={selectedRow.priority} />
                    <TicketStatusBadge status={selectedRow.status} />
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <InfoCard label={assigneeLabel} value={selectedRow.assignee || "-"} />
                  <InfoCard label="Kategori" value={`${selectedRow.issueGroup || "-"} / ${selectedRow.issueTemplate || "-"}`} />
                  {selectedRow.hedefSure ? <InfoCard label="Hedef süre" value={`${selectedRow.hedefSure.hedefLabel} • ${selectedRow.hedefSure.hedefTarihiLabel}`} /> : null}
                  {selectedRow.hedefSure ? <InfoCard label="Süre durumu" value={selectedRow.hedefSure.durumLabel} tone={selectedRow.hedefSure.durumTon} /> : null}
                  {selectedRow.leaveStatusSummary ? <InfoCard label="İzin durumu" value={selectedRow.leaveStatusSummary} /> : null}
                </div>

                <div className="rounded-2xl border border-border/70 bg-card/80 px-4 py-4 shadow-[var(--shadow-xs)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Talep detayı</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground">{selectedRow.description?.trim() || "Bu talep için açıklama girilmemiş."}</p>
                </div>

                {(selectedRow.relatedDocuments?.length || selectedRow.relatedDocument) ? (
                  <div className="rounded-2xl border border-border/70 bg-card/80 px-4 py-4 shadow-[var(--shadow-xs)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Bağlı evraklar</p>
                    <div className="mt-3 space-y-3">
                      {(selectedRow.relatedDocuments?.length ? selectedRow.relatedDocuments : selectedRow.relatedDocument ? [selectedRow.relatedDocument] : []).map((document) => {
                        const relationType = "relationType" in document && typeof document.relationType === "string" ? document.relationType : null;

                        return (
                          <div key={document.id} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                            <p className="text-sm font-medium text-foreground">{document.documentNo} - {document.title}</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {document.templateLabel}
                              {relationType ? ` • ${getDocumentRelationLabel(relationType)}` : ""}
                            </p>
                            <div className="mt-3">
                              <Button asChild variant="outline" size="sm">
                                <Link href={`/documents/${document.id}`} target="_blank">
                                  Belgeyi görüntüle
                                </Link>
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {selectedRow.attachments?.length ? (
                  <div className="rounded-2xl border border-border/70 bg-card/80 px-4 py-4 shadow-[var(--shadow-xs)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Dosya ekleri</p>
                    <div className="mt-3 space-y-3">
                      {selectedRow.attachments.map((attachment) => (
                        <div key={attachment.id} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                          <p className="text-sm font-medium text-foreground">{attachment.name}</p>
                          <p className="mt-1 text-xs text-muted-foreground">{attachment.sizeLabel} • {attachment.createdAt}</p>
                          <div className="mt-3">
                            <Button asChild variant="outline" size="sm">
                              <Link href={`/api/ticket-attachments/${attachment.id}`} target="_blank">
                                Dosyayı indir
                              </Link>
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <div>
                <TicketProcessPreview
                  status={selectedRow.status}
                  businessStatus={selectedRow.businessStatus}
                  approvalFlow={selectedRow.approvalFlow}
                  compact
                  statusAction={
                    selectedRow.canReopen ? (
                      <form action={reopenTicketByRequesterFormAction}>
                        <input type="hidden" name="ticketId" value={selectedRow.id} />
                        <Button type="submit" variant="outline" size="sm" className="gap-2">
                          <RotateCcw className="h-4 w-4" />
                          Talebi yeniden aç
                        </Button>
                      </form>
                    ) : null
                  }
                />
              </div>
            </div>
          </div>

          {selectedRow.approvalFlow ? (
            <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Onay akışı</p>
              <p className="mt-2 text-sm font-medium text-foreground">{selectedRow.approvalFlow.currentLabel}</p>
              <div className="mt-3 space-y-2">
                {selectedRow.approvalFlow.steps.map((step, index) => (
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

          {selectedRow.serviceTargets?.length ? (
            <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Hizmet hedefleri</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {selectedRow.serviceTargets.map((target) => (
                  <InfoCard
                    key={`${target.metricLabel}-${target.hedefTarihiLabel}`}
                    label={target.metricLabel}
                    value={`${target.durumLabel} • ${target.hedefLabel} • ${target.hedefTarihiLabel}`}
                    tone={target.durumTon}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {selectedRow.intakeEntries?.length ? (
            <div className="mt-5 rounded-2xl border border-border/70 bg-card/75 px-4 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">İlk ihtiyaç girdileri</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {selectedRow.intakeEntries.map((entry) => (
                  <div key={entry.key} className="rounded-xl border border-border/60 bg-background/80 px-3 py-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{entry.label}</p>
                    <p className="mt-2 text-sm text-foreground">{entry.value}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

        </div>

        <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Kayıt geçmişi</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {selectedRow.updates.length === 0 ? (
              <p className="text-sm text-muted-foreground">Henüz güncelleme yok.</p>
            ) : (
              selectedRow.updates.map((update) => (
                <TicketHistoryItem
                  key={update.id}
                  update={{
                    ...update,
                    createdAt: formatTicketDate(update.createdAt),
                  }}
                />
              ))
            )}
          </CardContent>
        </Card>

        <CollapsiblePanel title="Süreç zaman çizelgesi">
          {selectedRow.timeline?.length ? (
            selectedRow.timeline.map((event, index) => (
              <div key={`${event.type}-${event.createdAt}-${index}`} className="rounded-2xl border border-border/70 bg-background/80 px-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground">{getTicketEventTitle(event)}</p>
                  <p className="text-xs text-muted-foreground">{formatTimelineDate(event.createdAt)}</p>
                </div>
                <p className="mt-2 text-sm text-foreground">{getTicketEventSummary(event)}</p>
                <p className="mt-2 text-xs text-muted-foreground">{event.actorName ?? "Sistem"}</p>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">Henüz süreç hareketi yok.</p>
          )}
        </CollapsiblePanel>

        <RequesterTicketActions
          ticketId={selectedRow.id}
          canReopen={selectedRow.canReopen}
          canWithdraw={selectedRow.canWithdraw}
          canDelete={selectedRow.canDelete}
        />
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section key={group.label} className="space-y-3">
          <div className="flex items-center justify-between rounded-t-2xl border border-border/70 bg-[hsl(var(--surface-2))] px-4 py-3">
            <p className="text-sm font-semibold text-foreground">{group.label}</p>
            <Badge className="border border-border bg-card text-foreground">{group.rows.length}</Badge>
          </div>
          <div className="overflow-hidden rounded-b-2xl border border-t-0 border-border/70 bg-[hsl(var(--surface-1))]">
            <div className="grid grid-cols-[140px_minmax(0,1.5fr)_150px_120px] gap-3 border-b border-border/70 bg-[hsl(var(--surface-2))] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              <span>Kayıt No</span>
              <span>Kayıt</span>
              <span>Durum</span>
              <span>Tarih</span>
            </div>
            {group.rows.map((row) => (
              <Link
                key={row.id}
                href={`${basePath}?ticket=${row.id}`}
                className="row-hover grid w-full grid-cols-[140px_minmax(0,1.5fr)_150px_120px] gap-3 border-b border-border/70 px-4 py-3 text-left"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{row.ticketNo}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{row.issueGroup || "-"}</p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{row.title}</p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {row.leaveStatusSummary ?? row.hedefSure?.durumLabel ?? (row.description?.trim() || "Açıklama girilmemiş.")}
                  </p>
                </div>
                <div className="flex min-w-0 flex-col items-start gap-1">
                  <TicketStatusBadge status={row.status} />
                  <TicketPriorityBadge priority={row.priority} />
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Clock3 className="h-3.5 w-3.5" />
                  <span>{formatTicketDate(row.createdAt)}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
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
    <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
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

function InfoCard({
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
    <div className="rounded-2xl border border-border/70 bg-card/75 px-4 py-4 shadow-[var(--shadow-xs)]">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className={`mt-2 text-sm font-medium ${toneClass}`}>{value}</p>
    </div>
  );
}
