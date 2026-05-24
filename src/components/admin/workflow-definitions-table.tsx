"use client";

import { useActionState, useState } from "react";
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
import { useAppShell } from "@/components/app-shell";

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
  defaultUnitId: string | null;
  defaultUnitName: string | null;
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

type UnitOption = {
  id: string;
  name: string;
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
  units,
  requestCategories,
  serviceAreas,
}: {
  definitions: WorkflowDefinition[];
  groups: IssueGroupOption[];
  users: UserOption[];
  units: UnitOption[];
  requestCategories: UiDefinitionOption[];
  serviceAreas: UiDefinitionOption[];
}) {
  return (
    <div className="space-y-5">
      <IssueGroupManagement groups={groups} />
      <CreateWorkflowDefinitionForm groups={groups} users={users} units={units} requestCategories={requestCategories} serviceAreas={serviceAreas} />
      <section className="surface-1 rounded-[var(--radius-xl)] p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-foreground">Kategoriler</h3>
            <p className="text-sm text-muted-foreground">Önce kategoriyi seçin, sonra sadece gerektiğinde düzenleme modunu açın.</p>
          </div>
          <div className="rounded-full border border-border/70 bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
            Toplam {definitions.length} kayıt
          </div>
        </div>
        <div className="mt-5 space-y-3">
          {definitions.map((definition) => (
            <WorkflowRow
              key={definition.id}
              definition={definition}
              users={users}
              units={units}
              groups={groups}
              requestCategories={requestCategories}
              serviceAreas={serviceAreas}
            />
          ))}
          {definitions.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-border/70 px-4 py-8 text-center text-sm text-muted-foreground">
              Henüz kategori kaydı bulunmuyor.
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function IssueGroupManagement({ groups }: { groups: IssueGroupOption[] }) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createState, createAction] = useActionState<AdminActionState, FormData>(createIssueGroupDefinition, {
    status: "idle",
  });

  return (
    <section className="surface-1 rounded-[var(--radius-xl)] p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground">Sorun grupları</h3>
          <p className="text-sm text-muted-foreground">Kayıt açılışında görünen ana grup başlıklarını buradan yönetin.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((value) => !value)}
          className="rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          {showCreateForm ? "Vazgeç" : "Grup ekle"}
        </button>
      </div>

      {showCreateForm ? (
        <>
          <form action={createAction} className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1.4fr_140px_auto]">
            <input name="name" placeholder="Grup adı" className="native-field" />
            <input name="description" placeholder="Açıklama" className="native-field" />
            <input name="sortOrder" type="number" min="0" step="1" defaultValue="0" placeholder="Sıra" className="native-field" />
            <button
              type="submit"
              className="rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              Kaydet
            </button>
          </form>
          <InlineState state={createState} className="mt-3" />
        </>
      ) : null}

      <div className="mt-5 grid gap-3">
        {groups.map((group) => (
          <IssueGroupRow key={group.id} group={group} />
        ))}
        {groups.length === 0 ? (
          <div className="rounded-[var(--radius-lg)] border border-dashed border-border/70 px-4 py-8 text-center text-sm text-muted-foreground">
            Henüz sorun grubu tanımlanmadı.
          </div>
        ) : null}
      </div>
    </section>
  );
}

function IssueGroupRow({ group }: { group: IssueGroupOption }) {
  const [isEditing, setIsEditing] = useState(false);
  const [updateState, updateAction] = useActionState<AdminActionState, FormData>(updateIssueGroupDefinition, {
    status: "idle",
  });
  const [deleteState, deleteAction] = useActionState<AdminActionState, FormData>(deleteIssueGroupDefinition, {
    status: "idle",
  });
  const { requestConfirmation } = useAppShell();

  return (
    <div className="rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4">
      {isEditing ? (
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
                Kaydet
              </button>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="rounded-[var(--radius-md)] border border-border/70 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
              >
                Vazgeç
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_120px_auto] lg:items-center">
          <div>
            <div className="text-sm font-semibold text-foreground">{group.name}</div>
            <div className="mt-1 text-xs text-muted-foreground">Anahtar: {group.key}</div>
          </div>
          <div className="text-sm text-muted-foreground">{group.description?.trim() || "Açıklama girilmedi"}</div>
          <div className="text-sm font-medium text-foreground">Sıra {group.sortOrder}</div>
          <div className="flex flex-wrap justify-start gap-2 lg:justify-end">
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="rounded-[var(--radius-md)] border border-border/70 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
            >
              Düzenle
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-end gap-3 text-xs text-muted-foreground">
        <form action={deleteAction}>
          <input type="hidden" name="groupId" value={group.id} />
          <button
            type="submit"
            onClick={(event) => {
              event.preventDefault();
              requestConfirmation({
                title: "Sorun grubu silinsin mi?",
                message: `${group.name} grubu kalıcı olarak silinecek.`,
                confirmLabel: "Grubu sil",
                variant: "destructive",
                onConfirm: () => HTMLFormElement.prototype.submit.call(event.currentTarget.form!),
              });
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
  units,
  requestCategories,
  serviceAreas,
}: {
  groups: IssueGroupOption[];
  users: UserOption[];
  units: UnitOption[];
  requestCategories: UiDefinitionOption[];
  serviceAreas: UiDefinitionOption[];
}) {
  const { labels } = useUiConfig();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [state, action] = useActionState<AdminActionState, FormData>(createIssueTemplateDefinition, {
    status: "idle",
  });

  return (
    <section className="surface-1 rounded-[var(--radius-xl)] p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-foreground">Yeni kategori</h3>
          <p className="text-sm text-muted-foreground">Formu sadece ihtiyaç olduğunda açın; ekran sürekli düzenleme modunda kalmasın.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((value) => !value)}
          className="rounded-[var(--radius-md)] border border-border/70 bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
        >
          {showCreateForm ? "Vazgeç" : "Yeni kategori ekle"}
        </button>
      </div>
      {showCreateForm ? (
        <form action={action} className="mt-5 rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4">
          <div className="grid gap-4 lg:grid-cols-4">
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
              <option value="">Varsayılan kişi ataması yok</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.fullName}
                </option>
              ))}
            </select>
            <select name="defaultUnitId" defaultValue="" className="native-select">
              <option value="">Varsayılan birim kuyruğu yok</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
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
          </div>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="submit"
              className="rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              Kaydet
            </button>
            <InlineState state={state} />
          </div>
        </form>
      ) : null}
    </section>
  );
}

function WorkflowRow({
  definition,
  users,
  units,
  groups,
  requestCategories,
  serviceAreas,
}: {
  definition: WorkflowDefinition;
  users: UserOption[];
  units: UnitOption[];
  groups: IssueGroupOption[];
  requestCategories: UiDefinitionOption[];
  serviceAreas: UiDefinitionOption[];
}) {
  const { labels } = useUiConfig();
  const [isEditing, setIsEditing] = useState(false);
  const [state, action] = useActionState<AdminActionState, FormData>(updateIssueTemplateWorkflow, {
    status: "idle",
  });
  const [definitionState, definitionAction] = useActionState<AdminActionState, FormData>(updateIssueTemplateDefinition, {
    status: "idle",
  });
  const [deleteState, deleteAction] = useActionState<AdminActionState, FormData>(deleteIssueTemplateDefinition, {
    status: "idle",
  });
  const { requestConfirmation } = useAppShell();

  return (
    <article className="rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-3">
          <div>
            <h4 className="text-base font-semibold text-foreground">{definition.title}</h4>
            <p className="mt-1 text-sm text-muted-foreground">{definition.description?.trim() || "Açıklama girilmedi"}</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge>{definition.groupName}</Badge>
            <Badge>{labels.requestClass[definition.requestClass]}</Badge>
            <Badge>{definition.requiresApproval ? "Onaylı akış" : "Doğrudan akış"}</Badge>
            <Badge>{definition.defaultAssigneeId ? "Varsayılan atama var" : "Varsayılan atama yok"}</Badge>
            <Badge>{definition.defaultUnitId ? "Varsayılan birim var" : "Varsayılan birim yok"}</Badge>
            <Badge>Sıra {definition.sortOrder}</Badge>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <InfoCard label="Talep grubu" value={findOptionLabel(requestCategories, definition.requestCategoryKey) ?? "-"} />
            <InfoCard label="İş alanı" value={findOptionLabel(serviceAreas, definition.serviceAreaKey) ?? "-"} />
            <InfoCard
              label="Onay adımları"
              value={
                definition.requiresApproval
                  ? (definition.approvalRoles.length > 0
                      ? definition.approvalRoles.map((role) => labels.approvalRole[role]).join(" • ")
                      : "Tanımlanmadı")
                  : "Gerekmez"
              }
            />
            <InfoCard
              label="Varsayılan atanan"
              value={users.find((user) => user.id === definition.defaultAssigneeId)?.fullName ?? "-"}
            />
            <InfoCard label="Varsayılan birim" value={definition.defaultUnitName ?? "-"} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIsEditing((value) => !value)}
            className="rounded-[var(--radius-md)] border border-border/70 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
          >
            {isEditing ? "Düzenlemeyi kapat" : "Düzenle"}
          </button>
          <form action={deleteAction}>
            <input type="hidden" name="templateId" value={definition.id} />
            <button
              type="submit"
              onClick={(event) => {
                event.preventDefault();
                requestConfirmation({
                  title: "Kategori silinsin mi?",
                  message: `${definition.title} kategorisi kalıcı olarak silinecek.`,
                  confirmLabel: "Kategoriyi sil",
                  variant: "destructive",
                  onConfirm: () => HTMLFormElement.prototype.submit.call(event.currentTarget.form!),
                });
              }}
              className="rounded-[var(--radius-md)] bg-rose-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-rose-700"
            >
              Sil
            </button>
          </form>
        </div>
      </div>

      <InlineState state={definitionState} className="mt-3" />
      <InlineState state={state} className="mt-2" />
      <InlineState state={deleteState} className="mt-2" />

      {isEditing ? (
        <div className="mt-5 grid gap-4 xl:grid-cols-2">
          <form action={definitionAction} className="rounded-[var(--radius-lg)] border border-border/70 bg-background p-4">
            <input type="hidden" name="templateId" value={definition.id} />
            <div className="mb-3 text-sm font-semibold text-foreground">Kategori bilgileri</div>
            <div className="grid gap-3">
              <input name="title" defaultValue={definition.title} className="native-field" placeholder="Kategori adı" />
              <select name="groupId" defaultValue={String(definition.groupId)} className="native-select">
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
              <input name="description" defaultValue={definition.description ?? ""} placeholder="Açıklama" className="native-field" />
              <select name="requestCategoryKey" defaultValue={definition.requestCategoryKey ?? ""} className="native-select">
                <option value="">Talep grubu seçin</option>
                {requestCategories.map((category) => (
                  <option key={category.key} value={category.key}>
                    {category.label}
                  </option>
                ))}
              </select>
              <select name="serviceAreaKey" defaultValue={definition.serviceAreaKey ?? ""} className="native-select">
                <option value="">İş alanı seçin</option>
                {serviceAreas.map((serviceArea) => (
                  <option key={serviceArea.key} value={serviceArea.key}>
                    {serviceArea.label}
                  </option>
                ))}
              </select>
              <input name="sortOrder" type="number" min="0" step="1" defaultValue={String(definition.sortOrder)} className="native-field" />
            </div>
            <div className="mt-4">
              <button
                type="submit"
                className="rounded-[var(--radius-md)] border border-border/70 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
              >
                Bilgileri kaydet
              </button>
            </div>
          </form>

          <form action={action} className="rounded-[var(--radius-lg)] border border-border/70 bg-background p-4">
            <input type="hidden" name="templateId" value={definition.id} />
            <div className="mb-3 text-sm font-semibold text-foreground">Akış ve onay ayarları</div>
            <div className="grid gap-3">
              <select name="requestClass" defaultValue={definition.requestClass} className="native-select">
                {Object.values(RequestClass).map((value) => (
                  <option key={value} value={value}>
                    {labels.requestClass[value]}
                  </option>
                ))}
              </select>
              <select name="requiresApproval" defaultValue={definition.requiresApproval ? "true" : "false"} className="native-select">
                <option value="false">Onay gerekmez</option>
                <option value="true">Onay gerekir</option>
              </select>
              <input type="hidden" name="approvalLevels" value={definition.approvalLevels} />
              <select name="defaultAssigneeId" defaultValue={definition.defaultAssigneeId ?? ""} className="native-select">
                <option value="">- Atama yok -</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName}
                  </option>
                ))}
              </select>
              <select name="defaultUnitId" defaultValue={definition.defaultUnitId ?? ""} className="native-select">
                <option value="">- Varsayılan birim yok -</option>
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
              <div className="rounded-[var(--radius-md)] border border-border/70 p-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Onay adımları</div>
                <div className="flex flex-wrap gap-3">
                  {approvalRoles.map((role) => (
                    <label key={role} className="flex items-center gap-2 text-sm text-foreground">
                      <input
                        type="checkbox"
                        name="approvalRoles"
                        value={role}
                        defaultChecked={definition.approvalRoles.includes(role)}
                        className="h-4 w-4"
                      />
                      <span>{labels.approvalRole[role]}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-4">
              <button
                type="submit"
                className="rounded-[var(--radius-md)] border border-border/70 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
              >
                Akışı kaydet
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </article>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-border/70 bg-background px-3 py-1 font-medium text-muted-foreground">{children}</span>;
}

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-border/70 bg-background px-3 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm text-foreground">{value}</div>
    </div>
  );
}

function findOptionLabel(options: UiDefinitionOption[], key: string | null) {
  if (!key) return null;
  return options.find((option) => option.key === key)?.label ?? key;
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
