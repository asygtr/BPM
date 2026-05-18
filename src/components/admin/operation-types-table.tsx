"use client";

import { useActionState, useState } from "react";
import { RequestClass, TicketStatus } from "@prisma/client";
import {
  createOperationType,
  deleteOperationType,
  type AdminActionState,
  updateOperationType,
} from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useUiConfig } from "@/components/ui-config-provider";
import { useAppShell } from "@/components/app-shell";

type OperationTypeRow = {
  id: string;
  code: string;
  label: string;
  description: string | null;
  unitId: string | null;
  unitName: string | null;
  requestClass: RequestClass | null;
  issueTemplateId: number | null;
  issueTemplateTitle: string | null;
  allowedNextStatus: TicketStatus;
  requiresNote: boolean;
  isActive: boolean;
  sortOrder: number;
};

type UnitOption = {
  id: string;
  name: string;
};

type TemplateOption = {
  id: number;
  title: string;
  groupName: string;
};

export function OperationTypesTable({
  operationTypes,
  units,
  templates,
  isUnitScopedActor = false,
  scopedUnitId = null,
}: {
  operationTypes: OperationTypeRow[];
  units: UnitOption[];
  templates: TemplateOption[];
  isUnitScopedActor?: boolean;
  scopedUnitId?: string | null;
}) {
  const [showCreateForm, setShowCreateForm] = useState(false);

  return (
    <div className="space-y-6">
      <section className="surface-1 rounded-[var(--radius-xl)] border p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-foreground">İşlem adımları</h2>
            <p className="text-sm text-muted-foreground">
              Kayıt üzerinde seçilebilecek işlem seçeneklerini ve hedef durumlarını bu alandan yönetin.
            </p>
          </div>
          <Button onClick={() => setShowCreateForm(!showCreateForm)}>
            {showCreateForm ? "Formu kapat" : "+ Yeni işlem adımı"}
          </Button>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">Toplam {operationTypes.length} işlem adımı kayıtlı.</p>
      </section>

      {showCreateForm ? <CreateOperationTypeForm units={units} templates={templates} /> : null}

      <div className="panel-table">
        <table className="min-w-full">
          <thead className="panel-table-header">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">İşlem Tipi</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Kapsam</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Hedef Durum</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Kurallar</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">İşlemler</th>
            </tr>
          </thead>
          <tbody>
            {operationTypes.map((operationType) => (
              <OperationTypeRow
                key={operationType.id}
                operationType={operationType}
                units={units}
                templates={templates}
                canEdit={!isUnitScopedActor || operationType.unitId === null || operationType.unitId === scopedUnitId}
              />
            ))}
          </tbody>
        </table>
        {operationTypes.length === 0 ? (
          <div className="px-6 py-12 text-center text-muted-foreground">Henüz işlem tipi tanımı yok</div>
        ) : null}
      </div>
    </div>
  );
}

function CreateOperationTypeForm({
  units,
  templates,
}: {
  units: UnitOption[];
  templates: TemplateOption[];
}) {
  const { labels } = useUiConfig();
  const [state, action] = useActionState<AdminActionState, FormData>(createOperationType, {
    status: "idle",
  });

  return (
    <form action={action} className="surface-1 space-y-4 rounded-[var(--radius-xl)] border p-6">
      <h3 className="text-lg font-semibold text-foreground">Yeni işlem adımı</h3>

      <div className="grid gap-4 md:grid-cols-2">
        <TextField name="label" label="Görünen ad *" placeholder="Örn: Evrak teslim alındı" />
        <TextField name="code" label="Kod" placeholder="orn: evrak_teslim_alindi" />
      </div>

      <TextField name="description" label="Açıklama" placeholder="Bu seçenek hangi işlerde görünsün?" />

      <div className="grid gap-4 md:grid-cols-3">
        <SelectField name="unitId" label="Birim">
          <option value="">Tüm birimler</option>
          {units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </SelectField>

        <SelectField name="requestClass" label="Kayıt sınıfı">
          <option value="">Tüm sınıflar</option>
          {Object.values(RequestClass).map((value) => (
            <option key={value} value={value}>
              {labels.requestClass[value]}
            </option>
          ))}
        </SelectField>

        <SelectField name="issueTemplateId" label="Arıza / görev tanımı">
          <option value="">Tüm tanımlar</option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.groupName} / {template.title}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <SelectField name="allowedNextStatus" label="Hedef durum">
          <option value={TicketStatus.IN_PROGRESS}>{labels.ticketStatus[TicketStatus.IN_PROGRESS]}</option>
          <option value={TicketStatus.WAITING}>{labels.ticketStatus[TicketStatus.WAITING]}</option>
          <option value={TicketStatus.RESOLVED}>{labels.ticketStatus[TicketStatus.RESOLVED]}</option>
          <option value={TicketStatus.CLOSED}>{labels.ticketStatus[TicketStatus.CLOSED]}</option>
        </SelectField>

        <SelectField name="requiresNote" label="Not zorunlu mu?">
          <option value="false">Opsiyonel</option>
          <option value="true">Zorunlu</option>
        </SelectField>

        <TextField name="sortOrder" label="Sıralama" placeholder="0" type="number" />
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit">Kaydet</Button>
        {state.status === "error" ? <span className="text-sm text-red-600">{state.message}</span> : null}
        {state.status === "success" ? <span className="text-sm text-green-600">{state.message}</span> : null}
      </div>
    </form>
  );
}

function OperationTypeRow({
  operationType,
  units,
  templates,
  canEdit,
}: {
  operationType: OperationTypeRow;
  units: UnitOption[];
  templates: TemplateOption[];
  canEdit: boolean;
}) {
  const { labels } = useUiConfig();
  const [isEditing, setIsEditing] = useState(false);
  const [updateState, updateAction] = useActionState<AdminActionState, FormData>(updateOperationType, {
    status: "idle",
  });
  const [deleteState, deleteAction] = useActionState<AdminActionState, FormData>(deleteOperationType, {
    status: "idle",
  });
  const { requestConfirmation } = useAppShell();

  if (isEditing && canEdit) {
    return (
      <tr className="panel-table-row border-t border-border/70 bg-yellow-50/70">
        <td className="px-4 py-4 align-top">
          <form id={`operation-type-${operationType.id}`} action={updateAction} className="space-y-2">
            <input type="hidden" name="operationTypeId" value={operationType.id} />
            <TextField name="label" defaultValue={operationType.label} label="" />
            <TextField name="code" defaultValue={operationType.code} label="" />
            <TextField name="description" defaultValue={operationType.description ?? ""} label="" placeholder="Açıklama" />
          </form>
        </td>
        <td className="px-4 py-4 align-top">
          <div className="space-y-2">
            <SelectField name="unitId" label="" formId={`operation-type-${operationType.id}`} defaultValue={operationType.unitId ?? ""}>
          <option value="">Tüm birimler</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </SelectField>
            <SelectField name="requestClass" label="" formId={`operation-type-${operationType.id}`} defaultValue={operationType.requestClass ?? ""}>
          <option value="">Tüm sınıflar</option>
              {Object.values(RequestClass).map((value) => (
                <option key={value} value={value}>
                  {labels.requestClass[value]}
                </option>
              ))}
            </SelectField>
            <SelectField name="issueTemplateId" label="" formId={`operation-type-${operationType.id}`} defaultValue={operationType.issueTemplateId ? String(operationType.issueTemplateId) : ""}>
          <option value="">Tüm tanımlar</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.groupName} / {template.title}
                </option>
              ))}
            </SelectField>
          </div>
        </td>
        <td className="px-4 py-4 align-top">
          <SelectField name="allowedNextStatus" label="" formId={`operation-type-${operationType.id}`} defaultValue={operationType.allowedNextStatus}>
            <option value={TicketStatus.IN_PROGRESS}>{labels.ticketStatus[TicketStatus.IN_PROGRESS]}</option>
            <option value={TicketStatus.WAITING}>{labels.ticketStatus[TicketStatus.WAITING]}</option>
            <option value={TicketStatus.RESOLVED}>{labels.ticketStatus[TicketStatus.RESOLVED]}</option>
            <option value={TicketStatus.CLOSED}>{labels.ticketStatus[TicketStatus.CLOSED]}</option>
          </SelectField>
        </td>
        <td className="px-4 py-4 align-top">
          <div className="space-y-2">
            <SelectField name="requiresNote" label="" formId={`operation-type-${operationType.id}`} defaultValue={operationType.requiresNote ? "true" : "false"}>
              <option value="false">Not opsiyonel</option>
              <option value="true">Not zorunlu</option>
            </SelectField>
            <SelectField name="isActive" label="" formId={`operation-type-${operationType.id}`} defaultValue={operationType.isActive ? "true" : "false"}>
              <option value="true">Aktif</option>
              <option value="false">Pasif</option>
            </SelectField>
            <TextField name="sortOrder" type="number" label="" formId={`operation-type-${operationType.id}`} defaultValue={String(operationType.sortOrder)} />
          </div>
        </td>
        <td className="px-4 py-4 align-top text-sm">
          <div className="flex flex-wrap gap-2">
            <button type="submit" form={`operation-type-${operationType.id}`} className="font-medium text-green-700 hover:text-green-900">
              Kaydet
            </button>
            <button type="button" onClick={() => setIsEditing(false)} className="font-medium text-muted-foreground transition-colors hover:text-foreground">
              Vazgeç
            </button>
          </div>
          {updateState.status === "error" ? <p className="mt-2 text-xs text-red-600">{updateState.message}</p> : null}
        </td>
      </tr>
    );
  }

  return (
      <tr className="panel-table-row border-t border-border/70">
      <td className="px-4 py-4 align-top">
        <div className="text-sm font-medium text-foreground">{operationType.label}</div>
        <div className="text-xs text-muted-foreground">{operationType.code}</div>
        {operationType.description ? <div className="mt-1 text-xs text-muted-foreground">{operationType.description}</div> : null}
      </td>
      <td className="px-4 py-4 align-top text-sm text-foreground">
        <div>{operationType.unitName ?? "Tüm birimler"}</div>
        <div className="text-xs text-muted-foreground">{operationType.requestClass ? labels.requestClass[operationType.requestClass] : "Tüm sınıflar"}</div>
        <div className="text-xs text-muted-foreground">{operationType.issueTemplateTitle ?? "Tüm tanımlar"}</div>
      </td>
      <td className="px-4 py-4 align-top text-sm text-foreground">{labels.ticketStatus[operationType.allowedNextStatus]}</td>
      <td className="px-4 py-4 align-top text-sm text-foreground">
        <div>{operationType.requiresNote ? "Not zorunlu" : "Not opsiyonel"}</div>
        <div className="text-xs text-muted-foreground">
          {operationType.isActive ? "Aktif" : "Pasif"} • Sıra {operationType.sortOrder}
        </div>
      </td>
      <td className="px-4 py-4 align-top text-sm">
        {canEdit ? (
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => setIsEditing(true)} className="font-medium text-blue-600 hover:text-blue-800">
              Düzenle
            </button>
            <form action={deleteAction}>
              <input type="hidden" name="operationTypeId" value={operationType.id} />
              <button
                type="submit"
                className="font-medium text-red-600 hover:text-red-800"
                onClick={(event) => {
                  event.preventDefault();
                  requestConfirmation({
                    title: "İşlem adımı silinsin mi?",
                    message: `"${operationType.label}" işlem adımı kalıcı olarak silinecek.`,
                    confirmLabel: "İşlem adımını sil",
                    variant: "destructive",
                    onConfirm: () => HTMLFormElement.prototype.submit.call(event.currentTarget.form!),
                  });
                }}
              >
                Sil
              </button>
            </form>
          </div>
        ) : (
          <div className="text-xs text-muted-foreground">Birim dışı kayıt. Görüntülenebilir, düzenlenemez.</div>
        )}
        {deleteState.status === "error" ? <p className="mt-2 text-xs text-red-600">{deleteState.message}</p> : null}
      </td>
    </tr>
  );
}

function TextField({
  name,
  label,
  placeholder,
  type = "text",
  defaultValue,
  formId,
}: {
  name: string;
  label: string;
  placeholder?: string;
  type?: string;
  defaultValue?: string;
  formId?: string;
}) {
  return (
    <label className="block space-y-1">
      {label ? <span className="text-sm font-medium text-foreground">{label}</span> : null}
      <input
        type={type}
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder}
        form={formId}
        className="native-field"
      />
    </label>
  );
}

function SelectField({
  name,
  label,
  children,
  defaultValue,
  formId,
}: {
  name: string;
  label: string;
  children: React.ReactNode;
  defaultValue?: string;
  formId?: string;
}) {
  return (
    <label className="block space-y-1">
      {label ? <span className="text-sm font-medium text-foreground">{label}</span> : null}
      <Select
        name={name}
        defaultValue={defaultValue}
        form={formId}
      >
        {children}
      </Select>
    </label>
  );
}
