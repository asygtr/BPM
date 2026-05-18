"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { ManagedDocumentDepartment, ManagedDocumentLetterheadType, ManagedDocumentStatus, TicketPriority, TicketStatus } from "@prisma/client";
import { FileText, PencilLine, PlusCircle, Printer, Trash2, Upload } from "lucide-react";
import { createManagedDocumentProcessAction, saveManagedDocumentAction, type ManagedDocumentActionState } from "@/app/actions/documents";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type TemplateField = {
  key: string;
  label: string;
  type: "text" | "textarea" | "date" | "number" | "currency";
  required?: boolean;
  placeholder?: string;
};

type TemplateColumn = {
  key: string;
  label: string;
  placeholder?: string;
};

type TemplateOption = {
  key: string;
  label: string;
  description: string;
  department: ManagedDocumentDepartment;
  defaultTitle: string;
  processTemplateSlugs: string[];
  fields: TemplateField[];
  tableColumns?: TemplateColumn[];
  defaultRows?: number;
};

type LetterheadOption = {
  key: string;
  label: string;
  subtitle: string;
};

type DocumentSummary = {
  id: string;
  documentNo: string;
  title: string;
  templateKey: string;
  templateLabel: string;
  department: ManagedDocumentDepartment;
  status: ManagedDocumentStatus;
  updatedAt: string;
  fieldSchema: TemplateField[];
  fieldValues: Record<string, string>;
  tableSchema: TemplateColumn[];
  tableRows: Array<Record<string, string>>;
  letterheadType: ManagedDocumentLetterheadType;
  systemLetterheadKey?: string | null;
  customLetterheadName?: string | null;
  lastProcessedTicketId?: string | null;
  lastProcessedTicketNo?: string | null;
};

type ProcessTemplate = {
  id: number;
  slug: string;
  title: string;
  requiresApproval: boolean;
  requestClassLabel: string;
};

type UnitOption = {
  id: string;
  name: string;
  members: Array<{
    id: string;
    fullName: string;
  }>;
};

type ExistingTicketOption = {
  id: string;
  ticketNo: string;
  title: string;
  status: TicketStatus;
  issueGroupName: string;
  targetUnitName?: string | null;
};

const initialActionState: ManagedDocumentActionState = { status: "idle" };

export function DocumentWorkspace({
  activeTab,
  templates,
  letterheads,
  documents,
  processTemplates,
  units,
  existingTickets,
  selectedDocumentId,
  navigationBasePath = "/request/documents",
}: {
  activeTab: "create" | "process" | "library";
  templates: TemplateOption[];
  letterheads: LetterheadOption[];
  documents: DocumentSummary[];
  processTemplates: ProcessTemplate[];
  units: UnitOption[];
  existingTickets: ExistingTicketOption[];
  selectedDocumentId?: string | null;
  navigationBasePath?: string;
}) {
  const selectedDocument = selectedDocumentId ? documents.find((document) => document.id === selectedDocumentId) ?? null : null;

  if (activeTab === "process") {
    return (
      <DocumentProcessPanel
        documents={documents.filter((document) => document.status !== ManagedDocumentStatus.CANCELLED && document.status !== ManagedDocumentStatus.REJECTED)}
        templates={templates}
        processTemplates={processTemplates}
        units={units}
        existingTickets={existingTickets}
      />
    );
  }

  if (activeTab === "library") {
    return <DocumentLibraryPanel documents={documents} navigationBasePath={navigationBasePath} />;
  }

  return (
    <DocumentCreatePanel
      key={selectedDocument?.id ?? "new"}
      templates={templates}
      letterheads={letterheads}
      selectedDocument={selectedDocument}
      navigationBasePath={navigationBasePath}
    />
  );
}

function DocumentCreatePanel({
  templates,
  letterheads,
  selectedDocument,
  navigationBasePath,
}: {
  templates: TemplateOption[];
  letterheads: LetterheadOption[];
  selectedDocument: DocumentSummary | null;
  navigationBasePath: string;
}) {
  const router = useRouter();
  const formId = React.useId();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [state, action, pending] = useActionState(saveManagedDocumentAction, initialActionState);
  const initialTemplate = selectedDocument ? templates.find((template) => template.key === selectedDocument.templateKey) ?? templates[0] : templates[0];
  const [templateKey, setTemplateKey] = React.useState(initialTemplate?.key ?? "");
  const [title, setTitle] = React.useState(selectedDocument?.title ?? initialTemplate?.defaultTitle ?? "");
  const [letterheadType, setLetterheadType] = React.useState<ManagedDocumentLetterheadType>(
    selectedDocument?.letterheadType ?? ManagedDocumentLetterheadType.SYSTEM,
  );
  const [systemLetterheadKey, setSystemLetterheadKey] = React.useState(selectedDocument?.systemLetterheadKey ?? letterheads[0]?.key ?? "");
  const [letterheadModalOpen, setLetterheadModalOpen] = React.useState(false);
  const [selectedUploadName, setSelectedUploadName] = React.useState(selectedDocument?.customLetterheadName ?? "");
  const selectedTemplate = templates.find((template) => template.key === templateKey) ?? null;
  const [fieldSchema, setFieldSchema] = React.useState<TemplateField[]>(selectedDocument?.fieldSchema ?? initialTemplate?.fields ?? []);
  const [tableSchema, setTableSchema] = React.useState<TemplateColumn[]>(selectedDocument?.tableSchema ?? initialTemplate?.tableColumns ?? []);
  const [tableRows, setTableRows] = React.useState<Array<Record<string, string>>>(() => {
    if (selectedDocument?.tableRows.length) {
      return selectedDocument.tableRows;
    }

    return Array.from({ length: initialTemplate?.defaultRows ?? 0 }, () => ({}));
  });
  const [newFieldType, setNewFieldType] = React.useState<TemplateField["type"]>("text");

  React.useEffect(() => {
    if (!state.documentId || state.status !== "success") {
      return;
    }

    router.push(buildWorkspaceHref(navigationBasePath, { tab: "process" }));
  }, [navigationBasePath, router, state.documentId, state.status]);

  function applyTemplateSelection(nextTemplateKey: string) {
    const nextTemplate = templates.find((template) => template.key === nextTemplateKey);
    if (!nextTemplate) {
      return;
    }

    setTemplateKey(nextTemplateKey);

    if (selectedDocument && selectedDocument.templateKey === nextTemplate.key) {
      return;
    }

    setTitle(nextTemplate.defaultTitle);
    setFieldSchema(nextTemplate.fields.map((field) => ({ ...field })));
    setTableSchema((nextTemplate.tableColumns ?? []).map((column) => ({ ...column })));
    setTableRows(Array.from({ length: nextTemplate.defaultRows ?? 0 }, () => ({})));
    setLetterheadType(ManagedDocumentLetterheadType.SYSTEM);
    setSystemLetterheadKey(letterheads[0]?.key ?? "");
    setSelectedUploadName("");
  }

  if (!selectedTemplate) {
    return (
      <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
        <CardContent className="py-10 text-sm text-muted-foreground">Henüz evrak şablonu tanımlı değil.</CardContent>
      </Card>
    );
  }

  const selectedLetterheadSummary =
    letterheadType === ManagedDocumentLetterheadType.SYSTEM
      ? letterheads.find((letterhead) => letterhead.key === systemLetterheadKey)?.label ?? "Antet seçilmedi"
      : selectedUploadName || "PDF seçilmedi";

  return (
    <form id={formId} action={action} className="grid gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
      <input type="hidden" name="documentId" value={selectedDocument?.id ?? ""} />
      <input type="hidden" name="templateKey" value={templateKey} />
      <input type="hidden" name="title" value={title} />
      <input type="hidden" name="letterheadType" value={letterheadType} />
      <input type="hidden" name="systemLetterheadKey" value={letterheadType === ManagedDocumentLetterheadType.SYSTEM ? systemLetterheadKey : ""} />
      <input type="hidden" name="fieldSchemaJson" value={JSON.stringify(fieldSchema)} />
      <input type="hidden" name="tableSchemaJson" value={JSON.stringify(tableSchema)} />
      <input type="hidden" name="tableRowsJson" value={JSON.stringify(tableRows)} />
      <input
        ref={fileInputRef}
        name="letterheadFile"
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) {
            return;
          }

          setLetterheadType(ManagedDocumentLetterheadType.CUSTOM_UPLOAD);
          setSelectedUploadName(file.name);
        }}
      />

      <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
        <CardHeader>
          <CardTitle>Şablon ve antet</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="Evrak şablonu">
            <Select value={templateKey} onChange={(event) => applyTemplateSelection(event.target.value)}>
              {templates.map((template) => (
                <option key={template.key} value={template.key}>
                  {template.label}
                </option>
              ))}
            </Select>
          </Field>

          <div className="rounded-2xl border border-border/70 bg-background/70 px-4 py-4">
            <p className="text-sm font-medium text-foreground">{selectedTemplate.label}</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{selectedTemplate.description}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge className="border border-border bg-card text-foreground">{getDepartmentLabel(selectedTemplate.department)}</Badge>
              <Badge className="border border-border bg-card text-foreground">
                {tableSchema.length > 0 ? "Tablolu şablon" : "Serbest metin şablonu"}
              </Badge>
            </div>
          </div>

          <Field label="Antet kaynağı">
            <div className="space-y-3 rounded-2xl border border-border/70 bg-background/70 p-4">
              <div className="rounded-xl border border-border/60 bg-card/70 px-3 py-3 text-sm text-foreground">
                {selectedLetterheadSummary}
              </div>
              <Button type="button" variant="outline" className="w-full" onClick={() => setLetterheadModalOpen(true)}>
                Seç
              </Button>
              {selectedDocument?.customLetterheadName && letterheadType === ManagedDocumentLetterheadType.CUSTOM_UPLOAD ? (
                <p className="text-xs text-muted-foreground">Kayıtlı dosya: {selectedDocument.customLetterheadName}</p>
              ) : null}
            </div>
          </Field>

          <ActionFeedback state={state} />
        </CardContent>
      </Card>

      <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
        <CardHeader>
          <CardTitle>Belge içeriği</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <Field label="Belge başlığı">
            <Input value={title} onChange={(event) => setTitle(event.target.value)} required />
          </Field>

          <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">Alanlar</p>
                <p className="mt-1 text-xs text-muted-foreground">Etiketleri çift tıklayarak değiştirin, yeni alan ekleyin veya mevcut alanları kaldırın.</p>
              </div>
              <div className="flex items-center gap-2">
                <Select value={newFieldType} onChange={(event) => setNewFieldType(event.target.value as TemplateField["type"])} className="min-w-36">
                  <option value="text">Metin</option>
                  <option value="textarea">Uzun metin</option>
                  <option value="date">Tarih</option>
                  <option value="number">Sayı</option>
                  <option value="currency">Tutar</option>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setFieldSchema((current) => [
                      ...current,
                      {
                        key: `customField${Date.now()}`,
                        label: "Yeni alan",
                        type: newFieldType,
                        placeholder: "",
                      },
                    ])
                  }
                >
                  <PlusCircle className="mr-2 h-4 w-4" />
                  Alan ekle
                </Button>
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {fieldSchema.map((field, index) => (
              <EditableFieldBlock
                key={field.key}
                field={field}
                value={selectedDocument?.fieldValues?.[field.key] ?? ""}
                onLabelChange={(label) =>
                  setFieldSchema((current) => current.map((entry, entryIndex) => (entryIndex === index ? { ...entry, label } : entry)))
                }
                onRemove={() => setFieldSchema((current) => current.filter((_, entryIndex) => entryIndex !== index))}
                className={field.type === "textarea" ? "md:col-span-2" : undefined}
              />
            ))}
          </div>

          {tableSchema.length > 0 ? (
            <div className="space-y-3 rounded-2xl border border-border/70 bg-background/70 px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-foreground">Tablo satırları</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setTableRows((current) => [...current, Object.fromEntries(tableSchema.map((column) => [column.key, ""]))])}
                >
                  <PlusCircle className="mr-2 h-4 w-4" />
                  Satır ekle
                </Button>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {tableSchema.map((column, index) => (
                  <div key={column.key} className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <InlineEditableLabel
                        label={column.label}
                        onChange={(label) =>
                          setTableSchema((current) => current.map((entry, entryIndex) => (entryIndex === index ? { ...entry, label } : entry)))
                        }
                      />
                    </div>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setTableSchema((current) => current.filter((_, entryIndex) => entryIndex !== index))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setTableSchema((current) => [
                      ...current,
                      {
                        key: `column${Date.now()}`,
                        label: "Yeni kolon",
                        placeholder: "",
                      },
                    ])
                  }
                >
                  <PlusCircle className="mr-2 h-4 w-4" />
                  Kolon ekle
                </Button>
              </div>

              <div className="space-y-3">
                {tableRows.map((row, rowIndex) => (
                  <div key={`row-${rowIndex}`} className="rounded-xl border border-border/60 bg-card/80 px-3 py-3">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-foreground">Satır {rowIndex + 1}</p>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setTableRows((current) => current.filter((_, index) => index !== rowIndex))}>
                        Kaldır
                      </Button>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      {tableSchema.map((column) => (
                        <Field key={`${rowIndex}-${column.key}`} label={column.label}>
                          <Input
                            value={row[column.key] ?? ""}
                            placeholder={column.placeholder}
                            onChange={(event) =>
                              setTableRows((current) =>
                                current.map((currentRow, currentIndex) =>
                                  currentIndex === rowIndex
                                    ? {
                                        ...currentRow,
                                        [column.key]: event.target.value,
                                      }
                                    : currentRow,
                                ),
                              )
                            }
                          />
                        </Field>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="pt-4">
            <ActionFeedback state={state} />
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={pending} className="min-w-44">
              {pending ? "Kaydediliyor..." : "Evrak oluştur"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <LetterheadPickerDialog
        open={letterheadModalOpen}
        onOpenChange={setLetterheadModalOpen}
        onBrowsePdf={() => fileInputRef.current?.click()}
        letterheads={letterheads}
        letterheadType={letterheadType}
        selectedKey={systemLetterheadKey}
        selectedUploadName={selectedUploadName}
        onSelectSystem={(key) => {
          setLetterheadType(ManagedDocumentLetterheadType.SYSTEM);
          setSystemLetterheadKey(key);
          setLetterheadModalOpen(false);
        }}
      />
    </form>
  );
}

function EditableFieldBlock({
  field,
  value,
  onLabelChange,
  onRemove,
  className,
}: {
  field: TemplateField;
  value: string;
  onLabelChange: (label: string) => void;
  onRemove: () => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="space-y-2 rounded-2xl border border-border/70 bg-background/70 p-4">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <InlineEditableLabel label={field.label} onChange={onLabelChange} />
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
        {field.type === "textarea" ? (
          <Textarea
            name={`field:${field.key}`}
            defaultValue={value}
            placeholder={field.placeholder}
            required={field.required}
            rows={5}
          />
        ) : (
          <Input
            type={field.type === "date" ? "date" : "text"}
            name={`field:${field.key}`}
            defaultValue={value}
            placeholder={field.placeholder}
            required={field.required}
          />
        )}
      </div>
    </div>
  );
}

function InlineEditableLabel({
  label,
  onChange,
}: {
  label: string;
  onChange: (value: string) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(label);

  if (editing) {
    return (
      <Input
        value={draft}
        autoFocus
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          onChange(draft.trim() || label);
          setEditing(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onChange(draft.trim() || label);
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <button
      type="button"
      onDoubleClick={() => {
        setDraft(label);
        setEditing(true);
      }}
      className="flex w-full items-center justify-between gap-2 rounded-lg border border-dashed border-border/60 bg-card/60 px-3 py-2 text-left text-sm font-medium text-foreground"
      title="Çift tıklayıp etiketi değiştirin"
    >
      <span>{label}</span>
      <PencilLine className="h-4 w-4 text-muted-foreground" />
    </button>
  );
}

function LetterheadPickerDialog({
  open,
  onOpenChange,
  onBrowsePdf,
  letterheads,
  letterheadType,
  selectedKey,
  selectedUploadName,
  onSelectSystem,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBrowsePdf: () => void;
  letterheads: LetterheadOption[];
  letterheadType: ManagedDocumentLetterheadType;
  selectedKey: string;
  selectedUploadName: string;
  onSelectSystem: (key: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Antet seç</DialogTitle>
          <DialogDescription>Hazır antetlerden seçim yapın veya sadece PDF olarak yeni bir antet yükleyin.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 p-1">
          <div className="grid gap-4 md:grid-cols-2">
            {letterheads.map((letterhead) => {
              const active = letterheadType === ManagedDocumentLetterheadType.SYSTEM && selectedKey === letterhead.key;
              return (
                <button
                  key={letterhead.key}
                  type="button"
                  onClick={() => onSelectSystem(letterhead.key)}
                  className={`rounded-[24px] border px-5 py-5 text-left shadow-[var(--shadow-xs)] transition-[background-color,border-color,box-shadow,transform] ${
                    active
                      ? "border-primary/30 bg-primary/10 shadow-[var(--shadow-sm)]"
                      : "border-border/70 bg-[hsl(var(--surface-1))] hover:border-primary/30 hover:bg-[hsl(var(--surface-hover))] hover:shadow-[var(--shadow-sm)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-foreground">{letterhead.label}</p>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">{letterhead.subtitle}</p>
                    </div>
                    {active ? <Badge className="border border-primary/20 bg-primary text-primary-foreground">Seçili</Badge> : null}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="rounded-[24px] border border-dashed border-border/70 bg-background/70 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-base font-semibold text-foreground">PDF yükle</p>
              </div>
              <Button type="button" variant="outline" onClick={onBrowsePdf}>
                <Upload className="mr-2 h-4 w-4" />
                Gözat
              </Button>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{selectedUploadName || "Henüz PDF seçilmedi."}</p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DocumentProcessPanel({
  documents,
  templates,
  processTemplates,
  units,
  existingTickets,
}: {
  documents: DocumentSummary[];
  templates: TemplateOption[];
  processTemplates: ProcessTemplate[];
  units: UnitOption[];
  existingTickets: ExistingTicketOption[];
}) {
  return (
    <div className="space-y-4">
      {documents.length === 0 ? (
        <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            İşleme alınmaya hazır evrak bulunmuyor. Önce yeni bir evrak oluşturun.
          </CardContent>
        </Card>
      ) : (
        documents.map((document) => (
          <DocumentProcessCard
            key={document.id}
            document={document}
            template={templates.find((template) => template.key === document.templateKey) ?? null}
            processTemplates={processTemplates}
            units={units}
            existingTickets={existingTickets}
          />
        ))
      )}
    </div>
  );
}

function DocumentProcessCard({
  document,
  template,
  processTemplates,
  units,
  existingTickets,
}: {
  document: DocumentSummary;
  template: TemplateOption | null;
  processTemplates: ProcessTemplate[];
  units: UnitOption[];
  existingTickets: ExistingTicketOption[];
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(createManagedDocumentProcessAction, initialActionState);
  const [mode, setMode] = React.useState<"NEW_TICKET" | "ATTACH_TO_TICKET">("NEW_TICKET");
  const availableProcessTemplates = processTemplates
    .filter((processTemplate) => template?.processTemplateSlugs.includes(processTemplate.slug))
    .filter((processTemplate) => (template?.key === "internal-approval" ? processTemplate.requiresApproval : true))
    .sort((left, right) => {
      if (left.requiresApproval !== right.requiresApproval) {
        return left.requiresApproval ? -1 : 1;
      }

      return left.title.localeCompare(right.title, "tr");
    });
  const [processTemplateId, setProcessTemplateId] = React.useState(String(availableProcessTemplates[0]?.id ?? ""));
  const [targetUnitId, setTargetUnitId] = React.useState("");
  const [existingTicketId, setExistingTicketId] = React.useState("");
  const selectedUnit = units.find((unit) => unit.id === targetUnitId) ?? null;
  const selectedExistingTicket = existingTickets.find((ticket) => ticket.id === existingTicketId) ?? null;
  const resolvedProcessTemplateId = availableProcessTemplates.some(
    (processTemplate) => String(processTemplate.id) === processTemplateId
  )
    ? processTemplateId
    : String(availableProcessTemplates[0]?.id ?? "");

  React.useEffect(() => {
    if (state.status === "success" && state.ticketId) {
      router.push(mode === "ATTACH_TO_TICKET" ? `/tickets?ticket=${state.ticketId}` : `/incoming-tickets?ticket=${state.ticketId}`);
    }
  }, [mode, router, state.status, state.ticketId]);

  return (
    <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Badge className="border border-border bg-card text-foreground">{document.documentNo}</Badge>
              <Badge className="border border-border bg-card text-foreground">{getDocumentStatusLabel(document.status)}</Badge>
            </div>
            <CardTitle className="text-xl">{document.title}</CardTitle>
            <p className="text-sm text-muted-foreground">{document.templateLabel} • {getDepartmentLabel(document.department)}</p>
          </div>
          <Link href={`/documents/${document.id}`} target="_blank" className="shrink-0">
            <Button type="button" variant="outline">
              <Printer className="mr-2 h-4 w-4" />
              Belgeyi aç
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4 md:grid-cols-2">
          <input type="hidden" name="documentId" value={document.id} />
          <input type="hidden" name="mode" value={mode} />

          <div className="md:col-span-2 rounded-2xl border border-border/70 bg-background/70 p-4">
            <p className="text-sm font-medium text-foreground">İşleme alma biçimi</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <button
                type="button"
                onClick={() => setMode("NEW_TICKET")}
                className={`rounded-2xl border px-4 py-4 text-left transition-colors ${
                  mode === "NEW_TICKET" ? "border-primary/40 bg-primary/10" : "border-border/70 bg-card/70"
                }`}
              >
                <p className="text-sm font-semibold text-foreground">Yeni talep aç</p>
                <p className="mt-1 text-sm text-muted-foreground">Belgeyi bu evrak üzerinden yeni bir iş akışına sok.</p>
              </button>
              <button
                type="button"
                onClick={() => setMode("ATTACH_TO_TICKET")}
                className={`rounded-2xl border px-4 py-4 text-left transition-colors ${
                  mode === "ATTACH_TO_TICKET" ? "border-primary/40 bg-primary/10" : "border-border/70 bg-card/70"
                }`}
              >
                <p className="text-sm font-semibold text-foreground">Mevcut talebe ekle</p>
                <p className="mt-1 text-sm text-muted-foreground">Açık bir talebe ek evrak olarak iliştir.</p>
              </button>
            </div>
          </div>

          <Field label="Öncelik">
            <Select name="priority" defaultValue={TicketPriority.MEDIUM}>
              <option value={TicketPriority.LOW}>Düşük</option>
              <option value={TicketPriority.MEDIUM}>Orta</option>
              <option value={TicketPriority.HIGH}>Yüksek</option>
              <option value={TicketPriority.URGENT}>Acil</option>
            </Select>
          </Field>

          {mode === "NEW_TICKET" ? (
            <>
              <Field label="Süreç tipi">
                <Select name="issueTemplateId" value={resolvedProcessTemplateId} onChange={(event) => setProcessTemplateId(event.target.value)} required>
                  {availableProcessTemplates.map((processTemplate) => (
                    <option key={processTemplate.id} value={processTemplate.id}>
                      {processTemplate.title} ({getProcessTemplateLabel(processTemplate)})
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Hedef departman">
                <Select name="targetUnitId" value={targetUnitId} onChange={(event) => setTargetUnitId(event.target.value)} required>
                  <option value="">Departman seçin</option>
                  {units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Doğrudan sorumlu">
                <Select name="targetAssigneeId" defaultValue="">
                  <option value="">Birim iş listesine bırak</option>
                  {(selectedUnit?.members ?? []).map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.fullName}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          ) : (
            <>
              <input type="hidden" name="issueTemplateId" value="" />
              <input type="hidden" name="targetUnitId" value="" />
              <input type="hidden" name="targetAssigneeId" value="" />
              <Field label="Bağlanacak açık talep" className="md:col-span-2">
                <Select name="existingTicketId" value={existingTicketId} onChange={(event) => setExistingTicketId(event.target.value)} required>
                  <option value="">Talep seçin</option>
                  {existingTickets.map((ticket) => (
                    <option key={ticket.id} value={ticket.id}>
                      {ticket.ticketNo} • {ticket.title}
                    </option>
                  ))}
                </Select>
              </Field>
              {selectedExistingTicket ? (
                <div className="md:col-span-2 rounded-2xl border border-border/70 bg-background/70 px-4 py-4">
                  <p className="text-sm font-medium text-foreground">{selectedExistingTicket.ticketNo} • {selectedExistingTicket.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {selectedExistingTicket.issueGroupName}
                    {selectedExistingTicket.targetUnitName ? ` • ${selectedExistingTicket.targetUnitName}` : ""}
                    {` • ${getTicketStatusLabel(selectedExistingTicket.status)}`}
                  </p>
                </div>
              ) : null}
            </>
          )}

          <Field label="İşlem notu" className="md:col-span-2">
            <Textarea
              name="note"
              rows={4}
              placeholder={mode === "NEW_TICKET" ? "Onaylayana veya işlemi yapacak birime not ekleyin." : "Bu evrakın neden mevcut talebe eklendiğini açıklayın."}
            />
          </Field>

          <div className="md:col-span-2">
            <ActionFeedback state={state} />
          </div>

          <div className="md:col-span-2 flex justify-end">
            <Button
              type="submit"
              disabled={pending || (mode === "NEW_TICKET" ? availableProcessTemplates.length === 0 : existingTickets.length === 0 || !existingTicketId)}
            >
              {pending ? "Gönderiliyor..." : mode === "NEW_TICKET" ? "Onaya / işleme gönder" : "Talebe evrak ekle"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function DocumentLibraryPanel({
  documents,
  navigationBasePath,
}: {
  documents: DocumentSummary[];
  navigationBasePath: string;
}) {
  return (
    <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
      <CardHeader>
        <CardTitle>Evrak havuzu</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {documents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border px-5 py-10 text-center text-sm text-muted-foreground">
            Henüz oluşturulmuş evrak bulunmuyor.
          </div>
        ) : (
          documents.map((document) => (
            <div key={document.id} className="rounded-2xl border border-border/70 bg-background/70 px-4 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Badge className="border border-border bg-card text-foreground">{document.documentNo}</Badge>
                    <Badge className="border border-border bg-card text-foreground">{getDocumentStatusLabel(document.status)}</Badge>
                    {document.lastProcessedTicketNo ? (
                      <Badge className="border border-border bg-card text-foreground">Bağlı kayıt: {document.lastProcessedTicketNo}</Badge>
                    ) : null}
                  </div>
                  <p className="text-base font-medium text-foreground">{document.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {document.templateLabel} • {getDepartmentLabel(document.department)} • Son güncelleme {document.updatedAt}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!document.lastProcessedTicketId ? (
                    <Link href={buildWorkspaceHref(navigationBasePath, { tab: "create", document: document.id })}>
                      <Button type="button" variant="outline">Düzenle</Button>
                    </Link>
                  ) : null}
                  <Link href={`/documents/${document.id}`} target="_blank">
                    <Button type="button">
                      <FileText className="mr-2 h-4 w-4" />
                      Görüntüle
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

function buildWorkspaceHref(basePath: string, params: Record<string, string>) {
  const [pathname, existingQuery] = basePath.split("?");
  const query = new URLSearchParams(existingQuery ?? "");

  Object.entries(params).forEach(([key, value]) => {
    query.set(key, value);
  });

  const queryString = query.toString();
  return queryString ? `${pathname}?${queryString}` : pathname;
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={className}>
      <span className="mb-2 block text-sm font-medium text-foreground">{label}</span>
      {children}
    </label>
  );
}

function ActionFeedback({ state }: { state: ManagedDocumentActionState }) {
  if (state.status === "idle" || !state.message) {
    return null;
  }

  return (
    <div
      className={`rounded-xl border px-3 py-3 text-sm ${
        state.status === "success"
          ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-900"
          : "border-rose-500/20 bg-rose-500/10 text-rose-900"
      }`}
    >
      {state.message}
    </div>
  );
}

function getDepartmentLabel(department: ManagedDocumentDepartment) {
  return (
    {
      FINANCE: "Finans",
      ACCOUNTING: "Muhasebe",
      HR: "İK",
      ADMINISTRATIVE: "İdari işler",
      LEGAL: "Hukuk",
      GENERAL: "Genel",
    }[department] ?? department
  );
}

function getProcessTemplateLabel(processTemplate: ProcessTemplate) {
  if (processTemplate.requiresApproval) {
    return `Onaylı ${processTemplate.requestClassLabel.toLocaleLowerCase("tr-TR")}`;
  }

  return processTemplate.requestClassLabel;
}

function getTicketStatusLabel(status: TicketStatus) {
  return (
    {
      NEW: "Yeni",
      ON_APPROVAL: "Onay bekliyor",
      APPROVED: "Onaylandı",
      IN_PROGRESS: "İşlemde",
      WAITING: "Beklemede",
      RESOLVED: "Tamamlandı",
      REJECTED: "Reddedildi",
      CLOSED: "Kapandı",
    }[status] ?? status
  );
}

function getDocumentStatusLabel(status: ManagedDocumentStatus) {
  return (
    {
      DRAFT: "Taslak",
      READY: "Hazır",
      IN_PROCESS: "İşlemde",
      APPROVED: "Onaylandı",
      REJECTED: "Reddedildi",
      CANCELLED: "İptal",
    }[status] ?? status
  );
}
