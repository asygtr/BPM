"use client";

import { useActionState } from "react";
import { ApprovalRole, RequestClass } from "@prisma/client";
import {
  createIssueGroupDefinition,
  createIssueTemplateDefinition,
  deleteIssueGroupDefinition,
  deleteIssueTemplateDefinition,
  updateIssueGroupDefinition,
  updateIssueTemplateDefinition,
  updateIssueTemplateWorkflow,
  type AdminActionState,
} from "@/app/actions/admin";
import { useUiConfig } from "@/components/ui-config-provider";

type WorkflowDefinition = {
  id: number;
  title: string;
  description: string | null;
  requestCategoryKey: string | null;
  serviceAreaKey: string | null;
  groupId: number;
  groupName: string;
  requestClass: RequestClass;
  requiresApproval: boolean;
  approvalLevels: number;
  approvalRoles: ApprovalRole[];
  defaultAssigneeId: string | null;
  sortOrder: number;
};

type IssueGroupOption = {
  id: number;
  key: string;
  name: string;
  description: string | null;
  sortOrder: number;
};

type UserOption = {
  id: string;
  fullName: string;
};

type UiDefinitionOption = {
  key: string;
  label: string;
  description: string;
};

const approvalRoles = [ApprovalRole.UNIT_MANAGER, ApprovalRole.MANAGER, ApprovalRole.DIRECTOR] as const;

export function WorkflowDefinitionsTable({
  definitions,
  groups,
  users,
  requestCategories,
  serviceAreas,
}: {
  definitions: WorkflowDefinition[];
  groups: IssueGroupOption[];
  users: UserOption[];
  requestCategories: UiDefinitionOption[];
  serviceAreas: UiDefinitionOption[];
}) {
  return (
    <div className="space-y-5">
      <section className="surface-1 rounded-[var(--radius-xl)] p-5">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-foreground">Kategori yönetimi</h2>
          <p className="text-sm text-muted-foreground">Kayıt gruplarını, kategorileri, onay adımlarını ve varsayılan atamaları bu alandan yönetin.</p>
        </div>
      </section>
      <IssueGroupManagement groups={groups} />
      <CreateWorkflowDefinitionForm groups={groups} users={users} requestCategories={requestCategories} serviceAreas={serviceAreas} />
      <div className="panel-table">
        <table className="min-w-full">
          <thead className="panel-table-header">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Kategori</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Sınıf</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Onay</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Onay adımları</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Atanan kişi</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Durum</th>
            </tr>
          </thead>
          <tbody>
            {definitions.map((definition) => (
              <WorkflowRow
                key={definition.id}
                definition={definition}
                users={users}
                groups={groups}
                requestCategories={requestCategories}
                serviceAreas={serviceAreas}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function IssueGroupManagement({ groups }: { groups: IssueGroupOption[] }) {
  const [createState, createAction] = useActionState<AdminActionState, FormData>(createIssueGroupDefinition, {
    status: "idle",
  });

  return (
    <section className="surface-1 rounded-[var(--radius-xl)] p-5">
      <div className="space-y-1">
        <h3 className="text-base font-semibold text-foreground">Sorun grupları</h3>
        <p className="text-sm text-muted-foreground">Kayıt açılışında görünen ana grup başlıklarını buradan yönetin.</p>
      </div>

      <form action={createAction} className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1.4fr_140px_auto]">
        <input name="name" placeholder="Grup adı" className="native-field" />
        <input name="description" placeholder="Açıklama" className="native-field" />
        <input name="sortOrder" type="number" min="0" step="1" defaultValue="0" placeholder="Sıra" className="native-field" />
        <button
          type="submit"
          className="rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Grup ekle
        </button>
      </form>

      <InlineState state={createState} className="mt-3" />

      <div className="mt-5 grid gap-3">
        {groups.map((group) => (
          <IssueGroupRow key={group.id} group={group} />
        ))}
      </div>
    </section>
  );
}

function IssueGroupRow({ group }: { group: IssueGroupOption }) {
  const [updateState, updateAction] = useActionState<AdminActionState, FormData>(updateIssueGroupDefinition, {
    status: "idle",
  });
  const [deleteState, deleteAction] = useActionState<AdminActionState, FormData>(deleteIssueGroupDefinition, {
    status: "idle",
  });

  return (
    <div className="rounded-[var(--radius-lg)] p-4">
      <div className="grid gap-3 lg:grid-cols-[1.1fr_1.4fr_120px_auto]">
        <form action={updateAction} className="contents">
          <input type="hidden" name="groupId" value={group.id} />
          <input name="name" defaultValue={group.name} className="native-field" />
          <input name="description" defaultValue={group.description ?? ""} placeholder="Açıklama" className="native-field" />
          <input name="sortOrder" type="number" min="0" step="1" defaultValue={String(group.sortOrder)} className="native-field" />
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="rounded-[var(--radius-md)] border border-border/70 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
            >
              Grubu kaydet
            </button>
          </div>
        </form>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>Anahtar: {group.key}</span>
        <form action={deleteAction}>
          <input type="hidden" name="groupId" value={group.id} />
          <button
            type="submit"
            onClick={(event) => {
              if (!confirm(`${group.name} grubunu silmek istiyor musunuz?`)) {
                event.preventDefault();
              }
            }}
            className="rounded-[var(--radius-md)] bg-rose-600 px-3 py-1.5 font-medium text-white transition hover:bg-rose-700"
          >
            Sil
          </button>
        </form>
      </div>

      <InlineState state={updateState} className="mt-2" />
      <InlineState state={deleteState} className="mt-1" />
    </div>
  );
}

function CreateWorkflowDefinitionForm({
  groups,
  users,
  requestCategories,
  serviceAreas,
}: {
  groups: IssueGroupOption[];
  users: UserOption[];
  requestCategories: UiDefinitionOption[];
  serviceAreas: UiDefinitionOption[];
}) {
  const { labels } = useUiConfig();
  const [state, action] = useActionState<AdminActionState, FormData>(createIssueTemplateDefinition, {
    status: "idle",
  });

  return (
    <form action={action} className="surface-1 rounded-[var(--radius-xl)] p-5">
      <div className="space-y-1">
        <h3 className="text-base font-semibold text-foreground">Yeni kategori ekle</h3>
        <p className="text-sm text-muted-foreground">Yeni kategori oluşturup sınıfını ve onay adımlarını aynı anda tanımlayın.</p>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-4">
        <input name="title" placeholder="Kategori adı" className="native-field" />
        <select name="groupId" defaultValue="" className="native-select">
          <option value="">Grup seçin</option>
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
        <select name="requestClass" defaultValue={RequestClass.REQUEST} className="native-select">
          {Object.values(RequestClass).map((value) => (
            <option key={value} value={value}>
              {labels.requestClass[value]}
            </option>
          ))}
        </select>
        <input name="sortOrder" type="number" min="0" step="1" defaultValue="0" placeholder="Sıra" className="native-field" />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <input name="description" placeholder="Açıklama" className="native-field" />
        <select name="defaultAssigneeId" defaultValue="" className="native-select">
          <option value="">Varsayılan atanan kişi</option>
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.fullName}
            </option>
          ))}
        </select>
        <select name="requestCategoryKey" defaultValue="" className="native-select">
          <option value="">Talep grubu seçin</option>
          {requestCategories.map((category) => (
            <option key={category.key} value={category.key}>
              {category.label}
            </option>
          ))}
        </select>
        <select name="serviceAreaKey" defaultValue="" className="native-select">
          <option value="">İş alanı seçin</option>
          {serviceAreas.map((serviceArea) => (
            <option key={serviceArea.key} value={serviceArea.key}>
              {serviceArea.label}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <select name="requiresApproval" defaultValue="false" className="native-select max-w-56">
          <option value="false">Onay gerekmez</option>
          <option value="true">Onay gerekir</option>
        </select>
        <div className="flex flex-wrap gap-3">
          {approvalRoles.map((role) => (
            <label key={role} className="flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" name="approvalRoles" value={role} className="h-4 w-4" />
              <span>{labels.approvalRole[role]}</span>
            </label>
          ))}
        </div>
        <button
          type="submit"
          className="rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Kategoriyi ekle
        </button>
      </div>
      <InlineState state={state} className="mt-3" />
    </form>
  );
}

function WorkflowRow({
  definition,
  users,
  groups,
  requestCategories,
  serviceAreas,
}: {
  definition: WorkflowDefinition;
  users: UserOption[];
  groups: IssueGroupOption[];
  requestCategories: UiDefinitionOption[];
  serviceAreas: UiDefinitionOption[];
}) {
  const { labels } = useUiConfig();
  const [state, action] = useActionState<AdminActionState, FormData>(updateIssueTemplateWorkflow, {
    status: "idle",
  });
  const [definitionState, definitionAction] = useActionState<AdminActionState, FormData>(updateIssueTemplateDefinition, {
    status: "idle",
  });
  const [deleteState, deleteAction] = useActionState<AdminActionState, FormData>(deleteIssueTemplateDefinition, {
    status: "idle",
  });

  return (
    <tr className="panel-table-row border-t border-border/70">
      <td className="px-4 py-4">
        <form action={definitionAction} className="space-y-2">
          <input type="hidden" name="templateId" value={definition.id} />
          <input name="title" defaultValue={definition.title} className="native-field min-h-9 px-2 py-1 text-sm" />
          <select name="groupId" defaultValue={String(definition.groupId)} className="native-select min-h-9 px-2 py-1 text-sm">
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
          <input
            name="description"
            defaultValue={definition.description ?? ""}
            placeholder="Açıklama"
            className="native-field min-h-9 px-2 py-1 text-sm"
          />
          <select name="requestCategoryKey" defaultValue={definition.requestCategoryKey ?? ""} className="native-select min-h-9 px-2 py-1 text-sm">
            <option value="">Talep grubu seçin</option>
            {requestCategories.map((category) => (
              <option key={category.key} value={category.key}>
                {category.label}
              </option>
            ))}
          </select>
          <select name="serviceAreaKey" defaultValue={definition.serviceAreaKey ?? ""} className="native-select min-h-9 px-2 py-1 text-sm">
            <option value="">İş alanı seçin</option>
            {serviceAreas.map((serviceArea) => (
              <option key={serviceArea.key} value={serviceArea.key}>
                {serviceArea.label}
              </option>
            ))}
          </select>
          <input name="sortOrder" type="number" min="0" step="1" defaultValue={String(definition.sortOrder)} className="native-field min-h-9 px-2 py-1 text-sm" />
          <button
            type="submit"
            className="rounded-[var(--radius-md)] border border-border/70 px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            Kategoriyi kaydet
          </button>
        </form>
      </td>
      <td className="px-4 py-4">
        <form action={action} className="contents" key={`request-class-${definition.id}-${definition.requestClass}`}>
          <input type="hidden" name="templateId" value={definition.id} />
          <input type="hidden" name="requiresApproval" value={definition.requiresApproval ? "true" : "false"} />
          <input type="hidden" name="approvalLevels" value={definition.approvalLevels} />
          <input type="hidden" name="defaultAssigneeId" value={definition.defaultAssigneeId ?? ""} />
          {definition.approvalRoles.map((role) => (
            <input key={role} type="hidden" name="approvalRoles" value={role} />
          ))}
          <select
            key={`request-class-select-${definition.id}-${definition.requestClass}`}
            name="requestClass"
            defaultValue={definition.requestClass}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
            className="native-select min-h-9 px-2 py-1 text-sm"
          >
            {Object.values(RequestClass).map((value) => (
              <option key={value} value={value}>
                {labels.requestClass[value]}
              </option>
            ))}
          </select>
        </form>
      </td>
      <td className="px-4 py-4">
        <form action={action} className="contents" key={`requires-approval-${definition.id}-${definition.requiresApproval}`}>
          <input type="hidden" name="templateId" value={definition.id} />
          <input type="hidden" name="requestClass" value={definition.requestClass} />
          <input type="hidden" name="approvalLevels" value={definition.approvalLevels} />
          <input type="hidden" name="defaultAssigneeId" value={definition.defaultAssigneeId ?? ""} />
          {definition.approvalRoles.map((role) => (
            <input key={role} type="hidden" name="approvalRoles" value={role} />
          ))}
          <select
            key={`requires-approval-select-${definition.id}-${definition.requiresApproval}`}
            name="requiresApproval"
            defaultValue={definition.requiresApproval ? "true" : "false"}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
            className="native-select min-h-9 px-2 py-1 text-sm"
          >
            <option value="false">Gerekmez</option>
            <option value="true">Gerekir</option>
          </select>
        </form>
      </td>
      <td className="px-4 py-4">
        <form action={action} className="space-y-3" key={`approval-roles-${definition.id}-${definition.requiresApproval}-${definition.approvalRoles.join("-")}`}>
          <input type="hidden" name="templateId" value={definition.id} />
          <input type="hidden" name="requestClass" value={definition.requestClass} />
          <input type="hidden" name="requiresApproval" value={definition.requiresApproval ? "true" : "false"} />
          <input type="hidden" name="defaultAssigneeId" value={definition.defaultAssigneeId ?? ""} />
          <input type="hidden" name="approvalLevels" value={definition.approvalLevels} />
          <div className="space-y-2">
            {approvalRoles.map((role) => (
              <label key={role} className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  name="approvalRoles"
                  value={role}
                  defaultChecked={definition.approvalRoles.includes(role)}
                  disabled={!definition.requiresApproval}
                  className="h-4 w-4"
                />
                <span>{labels.approvalRole[role]}</span>
              </label>
            ))}
          </div>
          <button
            type="submit"
            className="rounded-[var(--radius-md)] border border-border/70 px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
            disabled={!definition.requiresApproval}
          >
            Onayları kaydet
          </button>
        </form>
      </td>
      <td className="px-4 py-4">
        <form action={action} className="contents" key={`assignee-${definition.id}-${definition.defaultAssigneeId ?? "none"}`}>
          <input type="hidden" name="templateId" value={definition.id} />
          <input type="hidden" name="requestClass" value={definition.requestClass} />
          <input type="hidden" name="requiresApproval" value={definition.requiresApproval ? "true" : "false"} />
          <input type="hidden" name="approvalLevels" value={definition.approvalLevels} />
          {definition.approvalRoles.map((role) => (
            <input key={role} type="hidden" name="approvalRoles" value={role} />
          ))}
          <select
            key={`assignee-select-${definition.id}-${definition.defaultAssigneeId ?? "none"}`}
            name="defaultAssigneeId"
            defaultValue={definition.defaultAssigneeId ?? ""}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
            className="native-select min-h-9 px-2 py-1 text-sm"
          >
            <option value="">- Atama yok -</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.fullName}
              </option>
            ))}
          </select>
        </form>
      </td>
      <td className="px-4 py-4 text-xs">
        <div className="space-y-2">
          <InlineState state={definitionState} />
          <InlineState state={state} />
          <InlineState state={deleteState} />
          <form action={deleteAction}>
            <input type="hidden" name="templateId" value={definition.id} />
            <button
              type="submit"
              onClick={(event) => {
                if (!confirm(`${definition.title} kategorisini silmek istiyor musunuz?`)) {
                  event.preventDefault();
                }
              }}
              className="rounded-[var(--radius-md)] bg-rose-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-rose-700"
            >
              Sil
            </button>
          </form>
        </div>
      </td>
    </tr>
  );
}

function InlineState({ state, className }: { state: AdminActionState; className?: string }) {
  if (state.status === "success") {
    return <p className={["text-sm text-emerald-600", className].filter(Boolean).join(" ")}>{state.message}</p>;
  }

  if (state.status === "error") {
    return <p className={["text-sm text-rose-600", className].filter(Boolean).join(" ")}>{state.message}</p>;
  }

  return null;
}
