import { ManagedDocumentDepartment } from "@prisma/client";

export type DocumentFieldType = "text" | "textarea" | "date" | "number" | "currency";

export type DocumentTemplateField = {
  key: string;
  label: string;
  type: DocumentFieldType;
  required?: boolean;
  placeholder?: string;
  pdfPlacement?: {
    x: number;
    y: number;
    width: number;
    fontSize?: number;
    label?: boolean;
  };
};

export type DocumentTemplateColumn = {
  key: string;
  label: string;
  placeholder?: string;
};

export type DocumentTemplateDefinition = {
  key: string;
  label: string;
  description: string;
  department: ManagedDocumentDepartment;
  defaultTitle: string;
  processTemplateSlugs: string[];
  fields: DocumentTemplateField[];
  tableColumns?: DocumentTemplateColumn[];
  defaultRows?: number;
};

export type DocumentFieldSnapshot = DocumentTemplateField;
export type DocumentColumnSnapshot = DocumentTemplateColumn;

export type SystemLetterheadOption = {
  key: string;
  label: string;
  subtitle: string;
};

export const systemLetterheadOptions: SystemLetterheadOption[] = [
  { key: "finance-standard", label: "Finans Anteti", subtitle: "Ödeme, talimat ve banka yazıları" },
  { key: "accounting-standard", label: "Muhasebe Anteti", subtitle: "Mutabakat ve kayıt yazıları" },
  { key: "general-corporate", label: "Kurumsal Antet", subtitle: "Genel resmi yazışma ve iç onaylar" },
];

export const managedDocumentTemplates: DocumentTemplateDefinition[] = [
  {
    key: "payment-instruction",
    label: "Ödeme Talimatı",
    description: "Banka veya iç onay için ödeme emri hazırlar.",
    department: ManagedDocumentDepartment.FINANCE,
    defaultTitle: "Ödeme Talimatı",
    processTemplateSlugs: ["banka-isleri", "fatura-masraf", "sozlesme-yazi"],
    fields: [
      { key: "documentDate", label: "Belge tarihi", type: "date", required: true, pdfPlacement: { x: 400, y: 118, width: 140, fontSize: 10 } },
      { key: "companyName", label: "Firma / Lehtar", type: "text", required: true, placeholder: "Firma adı", pdfPlacement: { x: 56, y: 176, width: 250, fontSize: 11, label: true } },
      { key: "iban", label: "IBAN", type: "text", required: true, placeholder: "TR...", pdfPlacement: { x: 320, y: 176, width: 220, fontSize: 10, label: true } },
      { key: "currency", label: "Para birimi", type: "text", required: true, placeholder: "TRY", pdfPlacement: { x: 56, y: 236, width: 100, fontSize: 10, label: true } },
      { key: "totalAmount", label: "Toplam tutar", type: "currency", required: true, placeholder: "0,00", pdfPlacement: { x: 180, y: 236, width: 140, fontSize: 10, label: true } },
      { key: "paymentReason", label: "Ödeme açıklaması", type: "textarea", required: true, placeholder: "Ödemenin gerekçesi", pdfPlacement: { x: 56, y: 296, width: 484, fontSize: 11, label: true } },
    ],
    tableColumns: [
      { key: "lineDescription", label: "Kalem", placeholder: "Açıklama" },
      { key: "lineAmount", label: "Tutar", placeholder: "0,00" },
    ],
    defaultRows: 1,
  },
  {
    key: "accounting-note",
    label: "Muhasebe Yazısı",
    description: "Muhasebe işlem talebi veya açıklama yazısı üretir.",
    department: ManagedDocumentDepartment.ACCOUNTING,
    defaultTitle: "Muhasebe Yazısı",
    processTemplateSlugs: ["fatura-masraf", "sozlesme-yazi"],
    fields: [
      { key: "documentDate", label: "Belge tarihi", type: "date", required: true, pdfPlacement: { x: 400, y: 118, width: 140, fontSize: 10 } },
      { key: "subject", label: "Konu", type: "text", required: true, placeholder: "Konu başlığı", pdfPlacement: { x: 56, y: 180, width: 484, fontSize: 12, label: true } },
      { key: "counterparty", label: "İlgili firma / kişi", type: "text", placeholder: "İlgili taraf", pdfPlacement: { x: 56, y: 236, width: 484, fontSize: 11, label: true } },
      { key: "body", label: "Açıklama", type: "textarea", required: true, placeholder: "Yazı içeriği", pdfPlacement: { x: 56, y: 296, width: 484, fontSize: 11, label: true } },
    ],
  },
  {
    key: "internal-approval",
    label: "İç Onay Formu",
    description: "Yönetim veya bölüm onayı gereken iç belgeyi hazırlar.",
    department: ManagedDocumentDepartment.GENERAL,
    defaultTitle: "İç Onay Formu",
    processTemplateSlugs: ["sozlesme-yazi"],
    fields: [
      { key: "documentDate", label: "Belge tarihi", type: "date", required: true, pdfPlacement: { x: 400, y: 118, width: 140, fontSize: 10 } },
      { key: "subject", label: "Konu", type: "text", required: true, pdfPlacement: { x: 56, y: 176, width: 484, fontSize: 12, label: true } },
      { key: "requestOwner", label: "Talep sahibi", type: "text", required: true, pdfPlacement: { x: 56, y: 232, width: 260, fontSize: 11, label: true } },
      { key: "body", label: "İçerik", type: "textarea", required: true, pdfPlacement: { x: 56, y: 292, width: 484, fontSize: 11, label: true } },
      { key: "decisionRequest", label: "Beklenen karar", type: "textarea", placeholder: "Onay / görüş / yönlendirme", pdfPlacement: { x: 56, y: 470, width: 484, fontSize: 11, label: true } },
    ],
  },
];

export function getManagedDocumentTemplates() {
  return managedDocumentTemplates;
}

export function getManagedDocumentTemplateByKey(key: string) {
  return managedDocumentTemplates.find((template) => template.key === key) ?? null;
}

export function cloneTemplateFieldSnapshots(fields: DocumentTemplateField[]) {
  return fields.map((field) => ({ ...field }));
}

export function cloneTemplateColumnSnapshots(columns?: DocumentTemplateColumn[]) {
  return (columns ?? []).map((column) => ({ ...column }));
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function renderLetterheadBlock(params: {
  letterheadLabel: string;
  letterheadSubtitle?: string;
  customPdfName?: string | null;
}) {
  return `
    <div style="border-bottom:2px solid #0f172a;padding-bottom:16px;margin-bottom:22px;">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;">
        <div>
          <p style="margin:0;font-size:24px;font-weight:700;color:#0f172a;">${escapeHtml(params.letterheadLabel)}</p>
          <p style="margin:6px 0 0;font-size:13px;color:#475569;">${escapeHtml(params.letterheadSubtitle ?? "Kurumsal evrak akışı")}</p>
        </div>
        ${params.customPdfName ? `<div style="font-size:12px;color:#64748b;text-align:right;">Yuklenen PDF: ${escapeHtml(params.customPdfName)}</div>` : ""}
      </div>
    </div>
  `;
}

export function renderManagedDocumentHtml(params: {
  templateLabel: string;
  title: string;
  fieldSchema: DocumentFieldSnapshot[];
  fieldValues: Record<string, string>;
  tableSchema: DocumentColumnSnapshot[];
  tableRows: Array<Record<string, string>>;
  letterheadKey?: string | null;
  customLetterheadPdfName?: string | null;
}) {
  const letterheadOption =
    systemLetterheadOptions.find((option) => option.key === params.letterheadKey) ?? systemLetterheadOptions[0];

  const bodySections = params.fieldSchema
    .map((field) => {
      if (field.key === "documentTitle") {
        return "";
      }

      const value = normalizeText(params.fieldValues[field.key]);
      if (!value) {
        return "";
      }

      return `
        <div style="margin-bottom:14px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">${escapeHtml(field.label)}</div>
          <div style="margin-top:5px;font-size:14px;line-height:1.7;color:#0f172a;white-space:pre-wrap;">${escapeHtml(value)}</div>
        </div>
      `;
    })
    .join("");

  const rowsWithContent = params.tableRows.filter((row) =>
    Object.values(row).some((value) => normalizeText(value).length > 0),
  );

  const tableSection =
    params.tableSchema.length > 0 && rowsWithContent.length > 0
      ? `
        <div style="margin-top:18px;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr>
                ${params.tableSchema
                  .map(
                    (column) => `
                      <th style="border:1px solid #cbd5e1;background:#f8fafc;padding:8px;text-align:left;color:#334155;">${escapeHtml(column.label)}</th>
                    `,
                  )
                  .join("")}
              </tr>
            </thead>
            <tbody>
              ${rowsWithContent
                .map(
                  (row) => `
                    <tr>
                      ${params.tableSchema
                        .map(
                          (column) => `
                            <td style="border:1px solid #cbd5e1;padding:8px;color:#0f172a;vertical-align:top;">${escapeHtml(
                              normalizeText(row[column.key]) || "-",
                            )}</td>
                          `,
                        )
                        .join("")}
                    </tr>
                  `,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `
      : "";

  return `
    <article style="font-family:Arial,Helvetica,sans-serif;background:#ffffff;color:#0f172a;padding:40px;max-width:920px;margin:0 auto;">
      ${renderLetterheadBlock({
        letterheadLabel: letterheadOption.label,
        letterheadSubtitle: letterheadOption.subtitle,
        customPdfName: params.customLetterheadPdfName,
      })}
      <div style="margin-bottom:22px;">
        <h1 style="margin:0;font-size:22px;line-height:1.3;">${escapeHtml(params.title)}</h1>
        <p style="margin:8px 0 0;font-size:13px;color:#64748b;">Şablon: ${escapeHtml(params.templateLabel)}</p>
      </div>
      ${bodySections || `<p style="font-size:14px;color:#64748b;">Henüz içerik girilmedi.</p>`}
      ${tableSection}
      <div style="margin-top:38px;border-top:1px dashed #cbd5e1;padding-top:18px;display:grid;grid-template-columns:1fr 1fr;gap:24px;">
        <div>
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">Hazırlayan</div>
          <div style="margin-top:32px;border-top:1px solid #94a3b8;padding-top:8px;font-size:13px;color:#0f172a;">İsim / İmza</div>
        </div>
        <div>
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">Onaylayan</div>
          <div style="margin-top:32px;border-top:1px solid #94a3b8;padding-top:8px;font-size:13px;color:#0f172a;">İsim / İmza</div>
        </div>
      </div>
    </article>
  `;
}

export function summarizeManagedDocument(params: {
  templateLabel: string;
  title: string;
  documentNo: string;
  fieldSchema: DocumentFieldSnapshot[];
  fieldValues: Record<string, string>;
}) {
  const lines = [`Belge No: ${params.documentNo}`, `Şablon: ${params.templateLabel}`, `Başlık: ${params.title}`];

  for (const field of params.fieldSchema.slice(0, 4)) {
    const value = normalizeText(params.fieldValues[field.key]);
    if (value) {
      lines.push(`${field.label}: ${value}`);
    }
  }

  return lines.join("\n");
}
