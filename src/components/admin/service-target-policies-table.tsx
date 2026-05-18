"use client";

import { useActionState, useState } from "react";
import { RequestClass, ServiceTargetMetric, TicketPriority } from "@prisma/client";
import {
  createServiceTargetPolicy,
  deleteServiceTargetPolicy,
  type AdminActionState,
  updateServiceTargetPolicy,
} from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useUiConfig } from "@/components/ui-config-provider";
import { useAppShell } from "@/components/app-shell";

type ServiceTargetPolicyRow = {
  id: string;
  name: string;
  description: string | null;
  unitId: string | null;
  unitName: string | null;
  issueTemplateId: number | null;
  issueTemplateTitle: string | null;
  requestClass: RequestClass | null;
  priority: TicketPriority | null;
  metric: ServiceTargetMetric;
  targetMinutes: number;
  warningMinutes: number | null;
  pauseOnWaiting: boolean;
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

const metricLabels: Record<ServiceTargetMetric, string> = {
  FIRST_RESPONSE: "İlk müdahale",
  RESOLUTION: "Tamamlama",
};

const priorityLabels: Record<TicketPriority, string> = {
  LOW: "Düşük",
  MEDIUM: "Orta",
  HIGH: "Yüksek",
  URGENT: "Acil",
};

export function ServiceTargetPoliciesTable({
  policies,
  units,
  templates,
  allowGlobalTargets = true,
  isUnitScopedActor = false,
  scopedUnitId = null,
}: {
  policies: ServiceTargetPolicyRow[];
  units: UnitOption[];
  templates: TemplateOption[];
  allowGlobalTargets?: boolean;
  isUnitScopedActor?: boolean;
  scopedUnitId?: string | null;
}) {
  const [showCreateForm, setShowCreateForm] = useState(false);

  return (
    <div className="space-y-6">
      <section className="surface-1 rounded-[var(--radius-xl)] border p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-foreground">Hizmet süresi hedefleri</h2>
            <p className="text-sm text-muted-foreground">
              Birim, kategori, sınıf ve önceliğe göre ilk müdahale veya tamamlama süresi tanımlayın.
            </p>
          </div>
          <Button onClick={() => setShowCreateForm(!showCreateForm)}>
            {showCreateForm ? "Formu kapat" : "+ Yeni hedef"}
          </Button>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">Toplam {policies.length} hedef politikası kayıtlı.</p>
      </section>

      {showCreateForm ? <CreateServiceTargetPolicyForm units={units} templates={templates} allowGlobalTargets={allowGlobalTargets} /> : null}

      <div className="panel-table">
        <table className="min-w-full">
          <thead className="panel-table-header">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Hedef</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Kapsam</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Süre</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Durum</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">İşlemler</th>
            </tr>
          </thead>
          <tbody>
            {policies.map((policy) => (
              <ServiceTargetPolicyRowView
                key={policy.id}
                policy={policy}
                units={units}
                templates={templates}
                allowGlobalTargets={allowGlobalTargets}
                canEdit={!isUnitScopedActor || policy.unitId === null || policy.unitId === scopedUnitId}
              />
            ))}
          </tbody>
        </table>
        {policies.length === 0 ? (
          <div className="px-6 py-12 text-center text-muted-foreground">Henüz hizmet hedefi tanımı yok</div>
        ) : null}
      </div>
    </div>
  );
}

function CreateServiceTargetPolicyForm({
  units,
  templates,
  allowGlobalTargets,
}: {
  units: UnitOption[];
  templates: TemplateOption[];
  allowGlobalTargets: boolean;
}) {
  const { labels } = useUiConfig();
  const [state, action] = useActionState<AdminActionState, FormData>(createServiceTargetPolicy, {
    status: "idle",
  });

  return (
    <form action={action} className="surface-1 space-y-4 rounded-[var(--radius-xl)] border p-6">
      <h3 className="text-lg font-semibold text-foreground">Yeni hizmet hedefi</h3>

      <div className="grid gap-4 md:grid-cols-2">
        <TextField name="name" label="Hedef adı *" placeholder="Örn: Acil talepler ilk müdahale" />
        <TextField name="description" label="Açıklama" placeholder="Bu hedef hangi durumlarda geçerli?" />
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <SelectField name="unitId" label="Birim">
          {allowGlobalTargets ? <option value="">Tüm birimler</option> : null}
          {units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </SelectField>

        <SelectField name="issueTemplateId" label="Kategori">
          <option value="">Tüm kategoriler</option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.groupName} / {template.title}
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

        <SelectField name="priority" label="Öncelik">
          <option value="">Tüm öncelikler</option>
          {Object.values(TicketPriority).map((value) => (
            <option key={value} value={value}>
              {priorityLabels[value]}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <SelectField name="metric" label="Hedef tipi">
          {Object.values(ServiceTargetMetric).map((value) => (
            <option key={value} value={value}>
              {metricLabels[value]}
            </option>
          ))}
        </SelectField>
        <TextField name="targetMinutes" label="Hedef süre (dakika) *" placeholder="240" type="number" />
        <TextField name="warningMinutes" label="Uyarı kala (dakika)" placeholder="30" type="number" />
        <TextField name="sortOrder" label="Sıralama" placeholder="0" type="number" />
      </div>

      <label className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-border/70 bg-background px-3 py-3 text-sm text-foreground">
        <input type="checkbox" name="pauseOnWaiting" defaultChecked className="h-4 w-4" />
        Beklemede geçen süre hedefi durdursun
      </label>

      <div className="flex items-center gap-3">
        <Button type="submit">Kaydet</Button>
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

function ServiceTargetPolicyRowView({
  policy,
  units,
  templates,
  allowGlobalTargets,
  canEdit,
}: {
  policy: ServiceTargetPolicyRow;
  units: UnitOption[];
  templates: TemplateOption[];
  allowGlobalTargets: boolean;
  canEdit: boolean;
}) {
  const { labels } = useUiConfig();
  const [isEditing, setIsEditing] = useState(false);
  const [updateState, updateAction] = useActionState<AdminActionState, FormData>(updateServiceTargetPolicy, {
    status: "idle",
  });
  const [deleteState, deleteAction] = useActionState<AdminActionState, FormData>(deleteServiceTargetPolicy, {
    status: "idle",
  });
  const { requestConfirmation } = useAppShell();

  if (isEditing) {
    const formId = `service-target-${policy.id}`;

    return (
      <tr className="panel-table-row border-t border-border/70 bg-yellow-50/70">
        <td className="px-4 py-4 align-top">
          <form id={formId} action={updateAction} className="space-y-2">
            <input type="hidden" name="policyId" value={policy.id} />
            <TextField name="name" defaultValue={policy.name} label="" />
            <TextField name="description" defaultValue={policy.description ?? ""} label="" placeholder="Açıklama" />
          </form>
        </td>
        <td className="px-4 py-4 align-top">
          <div className="space-y-2">
            <SelectField name="unitId" label="" formId={formId} defaultValue={policy.unitId ?? ""}>
              {allowGlobalTargets ? <option value="">Tüm birimler</option> : null}
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </SelectField>
            <SelectField name="issueTemplateId" label="" formId={formId} defaultValue={policy.issueTemplateId ? String(policy.issueTemplateId) : ""}>
              <option value="">Tüm kategoriler</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.groupName} / {template.title}
                </option>
              ))}
            </SelectField>
            <SelectField name="requestClass" label="" formId={formId} defaultValue={policy.requestClass ?? ""}>
              <option value="">Tüm sınıflar</option>
              {Object.values(RequestClass).map((value) => (
                <option key={value} value={value}>
                  {labels.requestClass[value]}
                </option>
              ))}
            </SelectField>
            <SelectField name="priority" label="" formId={formId} defaultValue={policy.priority ?? ""}>
              <option value="">Tüm öncelikler</option>
              {Object.values(TicketPriority).map((value) => (
                <option key={value} value={value}>
                  {priorityLabels[value]}
                </option>
              ))}
            </SelectField>
          </div>
        </td>
        <td className="px-4 py-4 align-top">
          <div className="space-y-2">
            <SelectField name="metric" label="" formId={formId} defaultValue={policy.metric}>
              {Object.values(ServiceTargetMetric).map((value) => (
                <option key={value} value={value}>
                  {metricLabels[value]}
                </option>
              ))}
            </SelectField>
            <TextField name="targetMinutes" type="number" label="" formId={formId} defaultValue={String(policy.targetMinutes)} />
            <TextField name="warningMinutes" type="number" label="" formId={formId} defaultValue={policy.warningMinutes ? String(policy.warningMinutes) : ""} />
          </div>
        </td>
        <td className="px-4 py-4 align-top">
          <div className="space-y-2">
            <SelectField name="isActive" label="" formId={formId} defaultValue={policy.isActive ? "true" : "false"}>
              <option value="true">Aktif</option>
              <option value="false">Pasif</option>
            </SelectField>
            <SelectField name="pauseOnWaiting" label="" formId={formId} defaultValue={policy.pauseOnWaiting ? "true" : "false"}>
              <option value="true">Beklemede durur</option>
              <option value="false">Beklemede işler</option>
            </SelectField>
            <TextField name="sortOrder" type="number" label="" formId={formId} defaultValue={String(policy.sortOrder)} />
          </div>
        </td>
        <td className="px-4 py-4 align-top text-sm">
          <div className="flex flex-wrap gap-2">
            <button type="submit" form={formId} className="font-medium text-green-700 hover:text-green-900">
              Kaydet
            </button>
            <button type="button" onClick={() => setIsEditing(false)} className="font-medium text-muted-foreground transition-colors hover:text-foreground">
              Vazgeç
            </button>
          </div>
          <ActionFeedback state={updateState} />
        </td>
      </tr>
    );
  }

  return (
    <tr className="panel-table-row border-t border-border/70">
      <td className="px-4 py-4 align-top">
        <div className="text-sm font-medium text-foreground">{policy.name}</div>
        <div className="text-xs text-muted-foreground">{metricLabels[policy.metric]}</div>
        {policy.description ? <div className="mt-1 text-xs text-muted-foreground">{policy.description}</div> : null}
      </td>
      <td className="px-4 py-4 align-top text-sm text-foreground">
        <div>{policy.unitName ?? "Tüm birimler"}</div>
        <div className="text-xs text-muted-foreground">{policy.issueTemplateTitle ?? "Tüm kategoriler"}</div>
        <div className="text-xs text-muted-foreground">
          {policy.requestClass ? labels.requestClass[policy.requestClass] : "Tüm sınıflar"} • {policy.priority ? priorityLabels[policy.priority] : "Tüm öncelikler"}
        </div>
      </td>
      <td className="px-4 py-4 align-top text-sm text-foreground">
        <div>{formatMinutes(policy.targetMinutes)}</div>
        <div className="text-xs text-muted-foreground">
          {policy.warningMinutes ? `${formatMinutes(policy.warningMinutes)} kala uyarı` : "Uyarı yok"}
        </div>
      </td>
      <td className="px-4 py-4 align-top text-sm text-foreground">
        <div>{policy.isActive ? "Aktif" : "Pasif"}</div>
        <div className="text-xs text-muted-foreground">
          {policy.pauseOnWaiting ? "Beklemede durur" : "Beklemede işler"} • Sıra {policy.sortOrder}
        </div>
      </td>
      <td className="px-4 py-4 align-top text-sm">
        {canEdit ? (
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => setIsEditing(true)} className="font-medium text-blue-600 hover:text-blue-800">
              Düzenle
            </button>
            <form action={deleteAction}>
              <input type="hidden" name="policyId" value={policy.id} />
              <button
                type="submit"
                className="font-medium text-red-600 hover:text-red-800"
                onClick={(event) => {
                  event.preventDefault();
                  requestConfirmation({
                    title: "Hizmet hedefi silinsin mi?",
                    message: `"${policy.name}" hedef politikası kalıcı olarak silinecek.`,
                    confirmLabel: "Hedefi sil",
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
        <ActionFeedback state={deleteState} />
      </td>
    </tr>
  );
}

function formatMinutes(minutes: number) {
  if (minutes % 1440 === 0) return `${minutes / 1440} gün`;
  if (minutes % 60 === 0) return `${minutes / 60} saat`;
  return `${minutes} dakika`;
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
      <Select name={name} defaultValue={defaultValue} form={formId}>
        {children}
      </Select>
    </label>
  );
}

function ActionFeedback({ state }: { state: AdminActionState }) {
  if (state.status === "success") {
    return <span className="text-sm text-green-600">{state.message}</span>;
  }

  if (state.status === "error") {
    return <span className="text-sm text-red-600">{state.message}</span>;
  }

  return null;
}
