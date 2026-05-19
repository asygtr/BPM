"use client";

import * as React from "react";
import { Download, FileText, Filter, Printer, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ReportSectionKey } from "@/app/(admin)/reports/page";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type {
  AssigneePerformanceRow,
  DistributionRow,
  DrilldownRow,
  RecentResolutionRow,
  ReportFilterValues,
  ReportMetric,
  ReportOptions,
  TrendPoint,
  UnitLoadRow,
} from "@/lib/reporting";
import { defaultReportColumnKeys, reportColumnDefinitions, type ReportColumnKey } from "@/lib/report-columns";
import { type ReportPresentation } from "@/lib/report-presentation";

type ReportsDashboardProps = {
  metrics: ReportMetric[];
  statusDistribution: DistributionRow[];
  priorityDistribution: DistributionRow[];
  trend: TrendPoint[];
  assigneePerformance: AssigneePerformanceRow[];
  unitLoad: UnitLoadRow[];
  recentResolutions: RecentResolutionRow[];
  drilldown: DrilldownRow[];
  filters: ReportFilterValues;
  options: ReportOptions;
  exportHref: string;
  excelExportHref: string;
  selectedSections: ReportSectionKey[];
  showResultsOnly?: boolean;
  hasReportRequest?: boolean;
  visibleColumns: ReportColumnKey[];
  autoPrint?: boolean;
  presentation: ReportPresentation;
};

export function ReportsDashboard(props: ReportsDashboardProps) {
  const {
    drilldown,
    filters,
    options,
    exportHref,
    excelExportHref,
    showResultsOnly = false,
    hasReportRequest = false,
    visibleColumns,
    autoPrint = false,
    presentation,
  } = props;
  const [activeAction, setActiveAction] = React.useState<"excel" | "csv" | "print" | null>(null);
  const [selectedColumns, setSelectedColumns] = React.useState<ReportColumnKey[]>(visibleColumns.length ? visibleColumns : defaultReportColumnKeys);
  const [draftPresentation, setDraftPresentation] = React.useState<ReportPresentation>(presentation);
  const [showColumnCustomizer, setShowColumnCustomizer] = React.useState(false);

  React.useEffect(() => {
    // State must stay aligned with the latest visible column props.
    setSelectedColumns(visibleColumns.length ? visibleColumns : defaultReportColumnKeys);
  }, [visibleColumns]);

  React.useEffect(() => {
    // Presentation state must reset when the incoming presentation prop changes.
    setDraftPresentation(presentation);
  }, [presentation]);

  React.useEffect(() => {
    if (!activeAction) {
      setShowColumnCustomizer(false);
      return;
    }

    setSelectedColumns([...defaultReportColumnKeys]);
  }, [activeAction]);

  React.useEffect(() => {
    if (!autoPrint) {
      return;
    }

    const frame = window.setTimeout(() => window.print(), 250);
    return () => window.clearTimeout(frame);
  }, [autoPrint]);

  return (
    <div className="space-y-6">
      {!showResultsOnly ? (
        <Card className="print-hidden border-border/70 bg-card/95">
          <CardHeader className="pb-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-xl">
                  <Filter className="h-4 w-4 text-primary" />
                  Filtreler
                </CardTitle>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form action="/reports#report-output" className="space-y-4">
              <input type="hidden" name="reportRequested" value="true" />
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <Field label="Atanan kişi">
                  <Select name="assigneeId" defaultValue={filters.assigneeId}>
                    <option value="">Tümü</option>
                    {options.assignees.map((user) => (
                      <option key={user.id} value={user.id}>{user.fullName}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Talebi açan">
                  <Select name="requesterId" defaultValue={filters.requesterId}>
                    <option value="">Tümü</option>
                    {options.requesters.map((user) => (
                      <option key={user.id} value={user.id}>{user.fullName}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Hedef birim">
                  <Select name="targetUnitId" defaultValue={filters.targetUnitId}>
                    <option value="">Tümü</option>
                    {options.units.map((unit) => (
                      <option key={unit.id} value={unit.id}>{unit.name}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Durum">
                  <Select name="status" defaultValue={filters.status}>
                    <option value="">Tümü</option>
                    <option value="NEW">Yeni</option>
                    <option value="ON_APPROVAL">Onay bekliyor</option>
                    <option value="APPROVED">Yönlendirildi</option>
                    <option value="IN_PROGRESS">İşlemde</option>
                    <option value="WAITING">Beklemede</option>
                    <option value="RESOLVED">Tamamlandı</option>
                    <option value="REJECTED">Reddedildi</option>
                    <option value="CLOSED">Kapandı</option>
                  </Select>
                </Field>
                <Field label="Öncelik">
                  <Select name="priority" defaultValue={filters.priority}>
                    <option value="">Tümü</option>
                    <option value="LOW">Düşük</option>
                    <option value="MEDIUM">Orta</option>
                    <option value="HIGH">Yüksek</option>
                    <option value="URGENT">Acil</option>
                  </Select>
                </Field>
                <Field label="Talep türü">
                  <Select name="requestClass" defaultValue={filters.requestClass}>
                    <option value="">Tümü</option>
                    <option value="INCIDENT">Arıza</option>
                    <option value="REQUEST">İstek</option>
                    <option value="TASK">Görev</option>
                  </Select>
                </Field>
                <Field label="Sorun grubu">
                  <Select name="issueGroupId" defaultValue={filters.issueGroupId}>
                    <option value="">Tümü</option>
                    {options.issueGroups.map((group) => (
                      <option key={group.id} value={group.id}>{group.name}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Malzeme adı">
                  <Input name="materialName" defaultValue={filters.materialName} placeholder="Dübel, kablo, matkap..." />
                </Field>
                <Field label="Malzeme kategorisi">
                  <Select name="materialCategory" defaultValue={filters.materialCategory}>
                    <option value="">Tümü</option>
                    <option value="CONSUMABLE">Sarf</option>
                    <option value="EQUIPMENT">Ekipman</option>
                  </Select>
                </Field>
                <Field label="Tarih modu">
                  <Select name="dateMode" defaultValue={filters.dateMode}>
                    <option value="created">Oluşturulma</option>
                    <option value="resolved">Çözülme</option>
                    <option value="updated">Güncellenme</option>
                  </Select>
                </Field>
                <Field label="Başlangıç">
                  <Input type="date" name="dateFrom" defaultValue={filters.dateFrom} />
                </Field>
                <Field label="Bitiş">
                  <Input type="date" name="dateTo" defaultValue={filters.dateTo} />
                </Field>
                <Field label="Arama">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input name="search" defaultValue={filters.search} placeholder="Kayıt no, başlık, kişi" className="pl-9" />
                  </div>
                </Field>
                <Field label="Hızlı işaretler">
                  <div className="grid gap-2">
                    <label className="flex items-center gap-2 text-sm text-foreground">
                      <input type="checkbox" name="onlyOpen" value="true" defaultChecked={filters.onlyOpen} />
                      Sadece açık kayıtlar
                    </label>
                    <label className="flex items-center gap-2 text-sm text-foreground">
                      <input type="checkbox" name="onlyUrgent" value="true" defaultChecked={filters.onlyUrgent} />
                      Sadece acil kayıtlar
                    </label>
                    <label className="flex items-center gap-2 text-sm text-foreground">
                      <input type="checkbox" name="reopenedOnly" value="true" defaultChecked={filters.reopenedOnly} />
                      Yeniden açılanlar
                    </label>
                    <label className="flex items-center gap-2 text-sm text-foreground">
                      <input type="checkbox" name="hasMaterials" value="true" defaultChecked={filters.hasMaterials} />
                      Sadece malzeme kayıtlı talepler
                    </label>
                  </div>
                </Field>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="submit" className="gap-2">
                  <SlidersHorizontal className="h-4 w-4" />
                  Raporla
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {hasReportRequest ? (
      <section id="report-output" className="report-output-shell">
        <Card className="border-border/70 bg-card/95 print:border-0 print:bg-white print:rounded-none">
          <CardHeader className="print:pb-4">
            <ReportHeader presentation={presentation} />
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <CardTitle className="text-xl print:text-lg">Rapor Tablosu</CardTitle>
              <div className="print-hidden flex flex-wrap gap-2">
                <ActionChip icon={Download} label="Excel olarak dışa aktar" onClick={() => setActiveAction("excel")} />
                <ActionChip icon={Printer} label="Yazdır" onClick={() => setActiveAction("print")} />
                <ActionChip icon={FileText} label="CSV indir" onClick={() => setActiveAction("csv")} />
                <a
                  href="/reports"
                  aria-label="Raporlamaya dön"
                  className="focus-ring group inline-flex h-10 min-w-10 items-center justify-start gap-0 overflow-hidden rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium text-muted-foreground transition-[background-color,color,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:bg-[hsl(var(--surface-hover))] hover:text-foreground active:scale-[0.985]"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" />
                  <span className="max-w-0 overflow-hidden whitespace-nowrap pl-0 opacity-0 transition-[max-width,opacity,padding] duration-[var(--motion-base)] ease-[var(--ease-standard)] group-hover:max-w-32 group-hover:pl-2 group-hover:opacity-100 group-focus-visible:max-w-32 group-focus-visible:pl-2 group-focus-visible:opacity-100">
                    Raporlamaya dön
                  </span>
                </a>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <ReportDocumentTable rows={drilldown} visibleColumns={visibleColumns} />
          </CardContent>
        </Card>
      </section>
      ) : null}

      <ColumnSelectionDialog
        action={activeAction}
        selectedColumns={selectedColumns}
        presentation={draftPresentation}
        showColumnCustomizer={showColumnCustomizer}
        onClose={() => setActiveAction(null)}
        onToggleCustomizer={() => setShowColumnCustomizer((current) => !current)}
        onToggleColumn={(column) =>
          setSelectedColumns((current) =>
            current.includes(column) ? current.filter((entry) => entry !== column) : [...current, column]
          )
        }
        onPresentationChange={(next) => setDraftPresentation(next)}
        onSubmit={() => {
          const normalizedPresentation = normalizePresentation({
            presentation: draftPresentation,
            filters,
            action: activeAction,
          });
          const href = buildActionHref({
            action: activeAction,
            exportHref,
            excelExportHref,
            selectedColumns,
            presentation: normalizedPresentation,
          });

          setActiveAction(null);

          if (!href) {
            return;
          }

          window.location.href = href;
        }}
      />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <label className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

function ReportDocumentTable({ rows, visibleColumns }: { rows: DrilldownRow[]; visibleColumns: ReportColumnKey[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Filtreye uyan kayıt bulunamadı.</p>;
  }

  const columns = reportColumnDefinitions.filter((column) => visibleColumns.includes(column.key));

  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-border/70 print:overflow-visible print:rounded-none print:border-0">
      <table className="report-document-table min-w-full border-collapse text-sm print:w-full print:text-[10px]">
        <thead className="bg-[hsl(var(--surface-2))] print:bg-transparent">
          <tr>
            {columns.map((column) => (
              <th key={column.key} className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="align-top">
              {columns.map((column) => (
                <td key={`${row.id}-${column.key}`} className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">
                  {getDrilldownValue(row, column.key)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ColumnSelectionDialog({
  action,
  selectedColumns,
  presentation,
  showColumnCustomizer,
  onClose,
  onToggleCustomizer,
  onToggleColumn,
  onPresentationChange,
  onSubmit,
}: {
  action: "excel" | "csv" | "print" | null;
  selectedColumns: ReportColumnKey[];
  presentation: ReportPresentation;
  showColumnCustomizer: boolean;
  onClose: () => void;
  onToggleCustomizer: () => void;
  onToggleColumn: (column: ReportColumnKey) => void;
  onPresentationChange: (next: ReportPresentation) => void;
  onSubmit: () => void;
}) {
  const actionLabel =
    action === "excel" ? "Excel olarak dışa aktar" : action === "csv" ? "CSV indir" : action === "print" ? "Yazdır" : "";
  const smartTitle = buildSuggestedTitle({ action, presentation, selectedColumns });
  const portraitColumnWarning =
    presentation.orientation === "portrait" && selectedColumns.length > 6
      ? "Dikey cikti icin 6'dan fazla sutun okunabilirligi dusurebilir."
      : "";

  return (
    <Dialog open={Boolean(action)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        overlayClassName="z-[120]"
        className="z-[121] w-[min(620px,calc(100vw-1rem))] max-h-[min(78vh,720px)] rounded-[20px] p-0"
      >
        <div className="flex max-h-[min(78vh,720px)] flex-col overflow-hidden rounded-[20px] bg-background">
          <div className="border-b border-border/80 bg-background px-4 py-3">
            <DialogHeader className="pr-10">
              <DialogTitle className="text-base tracking-[-0.03em]">{actionLabel} icin sutun secin</DialogTitle>
              <DialogDescription className="mt-1 text-xs leading-5">
                Sadece gormek istediginiz basliklari secin.
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="space-y-3 overflow-y-auto px-4 py-3">
            <div className="space-y-2">
              <label className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Rapor tipi</label>
              <Select
                value={presentation.preset}
                onChange={(event) => onPresentationChange(applyPreset(event.target.value as ReportPresentation["preset"], presentation))}
              >
                {reportPresets.map((preset) => (
                  <option key={preset.key} value={preset.key}>
                    {preset.label}
                  </option>
                ))}
              </Select>
              <p className="text-[11px] leading-5 text-muted-foreground">
                {reportPresets.find((preset) => preset.key === presentation.preset)?.description}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Sayfa yönü</label>
                <Select
                  value={presentation.orientation}
                  onChange={(event) => onPresentationChange({ ...presentation, orientation: event.target.value as ReportPresentation["orientation"] })}
                >
                  <option value="landscape">Yatay</option>
                  <option value="portrait">Dikey</option>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Hedef kişi / birim</label>
                <Input
                  value={presentation.audience}
                  onChange={(event) => onPresentationChange({ ...presentation, audience: event.target.value })}
                  placeholder="Orn: Finans mudurlugu"
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <label className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Rapor başlığı</label>
                <Input
                  value={presentation.title}
                  onChange={(event) => onPresentationChange({ ...presentation, title: event.target.value })}
                  placeholder={smartTitle}
                />
                {!presentation.title.trim() ? <p className="text-[11px] text-muted-foreground">Otomatik baslik onerisi: {smartTitle}</p> : null}
              </div>
              <div className="space-y-2 sm:col-span-2">
                <label className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Kısa açıklama</label>
                <Textarea
                  rows={2}
                  value={presentation.description}
                  onChange={(event) => onPresentationChange({ ...presentation, description: event.target.value })}
                  placeholder="Raporun amacini veya yorumunu kisaca yazin"
                  className="min-h-[72px]"
                />
              </div>
            </div>

            <div className="rounded-[18px] border border-border/80 bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold text-foreground">Sutunlar</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Varsayilan olarak tum sutunlar secili gelir.
                  </p>
                </div>
                <Button
                  type="button"
                  variant={showColumnCustomizer ? "secondary" : "outline"}
                  onClick={onToggleCustomizer}
                  className="h-8 rounded-xl px-3 text-xs"
                >
                  {showColumnCustomizer ? "Ozellestirmeyi gizle" : "Raporu ozellestir"}
                </Button>
              </div>

              {showColumnCustomizer ? (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {reportColumnDefinitions.map((column) => {
                    const checked = selectedColumns.includes(column.key);

                    return (
                      <label
                        key={column.key}
                        className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 transition ${
                          checked
                            ? "border-primary/30 bg-primary/10 shadow-[var(--shadow-xs)]"
                            : "border-border/80 bg-background hover:border-primary/20 hover:bg-accent/40"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleColumn(column.key)}
                          className="h-4 w-4 rounded border-border"
                        />
                        <p className="text-[13px] font-medium text-foreground">{column.label}</p>
                      </label>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {portraitColumnWarning ? (
              <div className="rounded-xl border border-amber-300/60 bg-amber-100/80 px-3 py-2 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-100">
                {portraitColumnWarning}
              </div>
            ) : null}

            <div className="pb-1 text-xs text-muted-foreground">
              {selectedColumns.length} sutun secili
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border/80 bg-background px-4 py-3">
            <p className="text-xs text-muted-foreground">
              En az bir sutun secmeniz gerekir.
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={onClose} className="h-9 gap-2 rounded-xl px-3">
                <X className="h-4 w-4" />
                Kapat
              </Button>
              <Button type="button" onClick={onSubmit} disabled={selectedColumns.length === 0} className="h-9 gap-2 rounded-xl px-4">
                Devam et
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ActionChip({ icon: Icon, label, onClick }: { icon: React.ComponentType<{ className?: string }>; label: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      aria-label={label}
      className="group min-w-10 justify-start gap-0 overflow-hidden px-3"
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="max-w-0 overflow-hidden whitespace-nowrap pl-0 opacity-0 transition-[max-width,opacity,padding] duration-[var(--motion-base)] ease-[var(--ease-standard)] group-hover:max-w-40 group-hover:pl-2 group-hover:opacity-100 group-focus-visible:max-w-40 group-focus-visible:pl-2 group-focus-visible:opacity-100">
        {label}
      </span>
    </Button>
  );
}

function buildActionHref({
  action,
  exportHref,
  excelExportHref,
  selectedColumns,
  presentation,
}: {
  action: "excel" | "csv" | "print" | null;
  exportHref: string;
  excelExportHref: string;
  selectedColumns: ReportColumnKey[];
  presentation: ReportPresentation;
}) {
  if (!action || selectedColumns.length === 0) {
    return null;
  }

  const target = new URL(
    action === "excel"
      ? excelExportHref
      : action === "csv"
        ? exportHref
        : `/reports?${new URLSearchParams({ reportRequested: "true", autoPrint: "true" }).toString()}`,
    window.location.origin
  );

  if (action === "print") {
    const current = new URL(window.location.href);
    current.searchParams.forEach((value, key) => {
      if (key !== "column") {
        target.searchParams.set(key, value);
      }
    });
  }

  target.searchParams.delete("column");
  selectedColumns.forEach((column) => target.searchParams.append("column", column));
  target.searchParams.set("reportPreset", presentation.preset);
  target.searchParams.set("orientation", presentation.orientation);

  if (presentation.title.trim()) target.searchParams.set("reportTitle", presentation.title.trim());
  else target.searchParams.delete("reportTitle");
  if (presentation.description.trim()) target.searchParams.set("reportDescription", presentation.description.trim());
  else target.searchParams.delete("reportDescription");
  if (presentation.audience.trim()) target.searchParams.set("reportAudience", presentation.audience.trim());
  else target.searchParams.delete("reportAudience");
  return `${target.pathname}${target.search}`;
}

const reportPresets = [
  { key: "standard", label: "Standart", description: "Genel tablo ve normal rapor akisi." },
  { key: "executive", label: "Yonetici ozeti", description: "Sunum ve yonetim paylasimi icin daha resmi." },
  { key: "personal", label: "Kisiye ozel", description: "Belirli bir kisi veya birim odakli cikti." },
  { key: "official", label: "Resmi cikti", description: "Aciklamasi ve basligi net, belge hissi yuksek." },
] as const;

function applyPreset(preset: ReportPresentation["preset"], current: ReportPresentation): ReportPresentation {
  if (preset === "executive") {
    return {
      ...current,
      preset,
      orientation: "landscape",
      title: current.title || "Yonetici ozet raporu",
      description: current.description || "Karar destek sunumlari icin hazirlanmis ozet rapor.",
    };
  }

  if (preset === "personal") {
    return {
      ...current,
      preset,
      title: current.title || "Kisiye ozel performans raporu",
      description: current.description || "Belirli kisi veya birim icin hazirlanan odakli rapor.",
    };
  }

  if (preset === "official") {
    return {
      ...current,
      preset,
      orientation: "portrait",
      title: current.title || "Resmi rapor dokumu",
      description: current.description || "Kurumsal paylasim icin duzenlenmis resmi rapor ciktisi.",
    };
  }

  return {
    ...current,
    preset,
  };
}

function buildSuggestedTitle({
  action,
  presentation,
  selectedColumns,
}: {
  action: "excel" | "csv" | "print" | null;
  presentation: ReportPresentation;
  selectedColumns: ReportColumnKey[];
}) {
  const mode =
    presentation.preset === "executive"
      ? "Yonetici ozet"
      : presentation.preset === "personal"
        ? "Kisiye ozel"
        : presentation.preset === "official"
          ? "Resmi rapor"
          : "Genel rapor";
  const output = action === "excel" ? "Excel" : action === "csv" ? "CSV" : action === "print" ? "Yazdirma" : "Rapor";
  return `${mode} - ${output} (${selectedColumns.length} sutun)`;
}

function normalizePresentation({
  presentation,
  filters,
  action,
}: {
  presentation: ReportPresentation;
  filters: ReportFilterValues;
  action: "excel" | "csv" | "print" | null;
}) {
  const next = { ...presentation };
  if (!next.title.trim()) {
    const statusPart = filters.status ? ` - ${filters.status}` : "";
    const typePart = filters.requestClass ? ` - ${filters.requestClass}` : "";
    const actionPart = action === "excel" ? "Excel" : action === "csv" ? "CSV" : action === "print" ? "Yazdirma" : "Rapor";
    next.title = `${buildPresetTitle(next.preset)}${typePart}${statusPart} ${actionPart}`.trim();
  }

  if (!next.description.trim()) {
    next.description =
      next.preset === "executive"
        ? "Yonetsel inceleme ve karar surecleri icin hazirlandi."
        : next.preset === "personal"
          ? "Secilen kisi veya birim odaginda hazirlandi."
          : next.preset === "official"
            ? "Kurumsal paylasim ve arsivleme amaciyla hazirlandi."
            : "Secili filtrelere gore sistem tarafindan olusturuldu.";
  }

  return next;
}

function buildPresetTitle(preset: ReportPresentation["preset"]) {
  if (preset === "executive") return "Yonetici ozet raporu";
  if (preset === "personal") return "Kisiye ozel rapor";
  if (preset === "official") return "Resmi rapor";
  return "Genel rapor";
}

function ReportHeader({ presentation }: { presentation: ReportPresentation }) {
  const hasMeta = presentation.title || presentation.description || presentation.audience;
  if (!hasMeta) {
    return (
      <div className="mb-4 rounded-2xl border border-border/60 bg-background/80 px-4 py-3 print:mb-3 print:rounded-none print:border print:px-3 print:py-2">
        <p className="text-lg font-semibold text-foreground print:text-base">Standart rapor görünümü</p>
        <p className="mt-1 text-sm text-muted-foreground print:text-[11px]">
          Varsayilan rapor ozeti kullaniliyor.
        </p>
      </div>
    );
  }

  return (
    <div className="mb-4 rounded-2xl border border-border/60 bg-background/80 px-4 py-3 print:mb-3 print:rounded-none print:border print:px-3 print:py-2">
      <p className="text-lg font-semibold text-foreground print:text-base">{presentation.title || "Ozellestirilmis rapor"}</p>
      {presentation.description ? <p className="mt-1 text-sm leading-6 text-muted-foreground print:text-[11px]">{presentation.description}</p> : null}
      {presentation.audience ? (
        <p className="mt-2 text-xs text-muted-foreground print:text-[10px]">
          Hedef: {presentation.audience}
        </p>
      ) : null}
    </div>
  );
}

function getDrilldownValue(row: DrilldownRow, column: ReportColumnKey) {
  const map: Record<ReportColumnKey, string> = {
    ticketNo: row.ticketNo,
    title: row.title,
    requester: row.requesterName,
    assignee: row.assigneeName,
    unit: row.unitName,
    issueGroup: row.issueGroupName,
    requestClass: row.requestClassLabel,
    status: row.statusLabel,
    priority: row.priorityLabel,
    materialSummary: row.materialSummary,
    consumableSummary: row.consumableSummary,
    serviceTargetStatus: row.serviceTargetStatus ?? "-",
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt,
  };

  return map[column];
}
