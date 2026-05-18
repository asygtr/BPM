export const reportColumnDefinitions = [
  { key: "ticketNo", label: "Talep No" },
  { key: "title", label: "Başlık" },
  { key: "requester", label: "Talep Sahibi" },
  { key: "assignee", label: "Atanan" },
  { key: "unit", label: "Birim" },
  { key: "issueGroup", label: "Grup" },
  { key: "requestClass", label: "Sınıf" },
  { key: "status", label: "Durum" },
  { key: "priority", label: "Öncelik" },
  { key: "materialSummary", label: "Malzeme Kullanımı" },
  { key: "consumableSummary", label: "Sarf Özeti" },
  { key: "serviceTargetStatus", label: "Hedef" },
  { key: "createdAt", label: "Oluşturulma" },
  { key: "resolvedAt", label: "Çözülme" },
] as const;

export type ReportColumnKey = (typeof reportColumnDefinitions)[number]["key"];

export const defaultReportColumnKeys: ReportColumnKey[] = reportColumnDefinitions.map((column) => column.key);

export function parseSelectedReportColumns(params: URLSearchParams | Record<string, string | string[] | undefined>) {
  const rawValues =
    params instanceof URLSearchParams
      ? params.getAll("column")
      : (() => {
          const value = params.column;
          if (Array.isArray(value)) return value;
          return value ? [value] : [];
        })();

  const valid = rawValues.filter((value): value is ReportColumnKey =>
    reportColumnDefinitions.some((column) => column.key === value)
  );

  return valid.length > 0 ? valid : [...defaultReportColumnKeys];
}
