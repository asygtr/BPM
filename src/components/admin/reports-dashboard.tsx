"use client";

import { Download, Filter, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ReportPrintButton } from "@/components/admin/report-print-button";
import type { ReportSectionKey } from "@/app/(admin)/reports/page";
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
};

export function ReportsDashboard(props: ReportsDashboardProps) {
  const {
    drilldown,
    filters,
    options,
    exportHref,
    excelExportHref,
    showResultsOnly = false,
  } = props;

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

      <section id="report-output" className="report-output-shell">
        <Card className="border-border/70 bg-card/95 print:border-0 print:bg-white print:rounded-none">
          <CardHeader className="print:pb-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <CardTitle className="text-xl print:text-lg">Rapor Tablosu</CardTitle>
              <div className="print-hidden flex flex-wrap gap-2">
                <a
                  href={excelExportHref}
                  className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface-1))] px-4 py-2 text-sm font-medium text-foreground transition-[background-color,border-color,color,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:border-[hsl(var(--border-strong))] hover:bg-[hsl(var(--surface-hover))] active:scale-[0.985]"
                >
                  <Download className="h-4 w-4" />
                  Excel olarak dışa aktar
                </a>
                <ReportPrintButton />
                <a
                  href={exportHref}
                  className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-md)] px-4 py-2 text-sm font-medium text-muted-foreground transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:bg-[hsl(var(--surface-hover))] hover:text-foreground"
                >
                  <Download className="h-4 w-4" />
                  CSV indir
                </a>
                <a
                  href="/reports"
                  className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-md)] px-4 py-2 text-sm font-medium text-muted-foreground transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:bg-[hsl(var(--surface-hover))] hover:text-foreground"
                >
                  <RotateCcw className="h-4 w-4" />
                  Raporlamaya dön
                </a>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <ReportDocumentTable rows={drilldown} />
          </CardContent>
        </Card>
      </section>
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

function ReportDocumentTable({ rows }: { rows: DrilldownRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Filtreye uyan kayıt bulunamadı.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-border/70 print:overflow-visible print:rounded-none print:border-0">
      <table className="report-document-table min-w-full border-collapse text-sm print:w-full print:text-[10px]">
        <thead className="bg-[hsl(var(--surface-2))] print:bg-transparent">
          <tr>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Talep No</th>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Başlık</th>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Talep Sahibi</th>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Atanan</th>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Birim</th>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Durum</th>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Öncelik</th>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Tür</th>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Hedef</th>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Oluşturma</th>
            <th className="border-b border-border/70 px-3 py-3 text-left font-semibold text-foreground print:px-2 print:py-2">Çözülme</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="align-top">
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.ticketNo}</td>
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.title}</td>
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.requesterName}</td>
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.assigneeName}</td>
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.unitName}</td>
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.statusLabel}</td>
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.priorityLabel}</td>
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.requestClassLabel}</td>
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.serviceTargetStatus ?? "-"}</td>
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.createdAt}</td>
              <td className="border-b border-border/60 px-3 py-3 text-foreground print:px-2 print:py-2">{row.resolvedAt}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
