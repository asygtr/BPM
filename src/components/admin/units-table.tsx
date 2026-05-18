"use client";

import { useActionState, useState } from "react";
import { Building2, PencilLine, Plus, Trash2, UserRoundCog } from "lucide-react";
import { createUnit, updateUnit, deleteUnit, AdminActionState } from "@/app/actions/admin";
import { useAppShell } from "@/components/app-shell";

interface Unit {
  id: string;
  name: string;
  description: string | null;
  managerId: string | null;
  managerName: string | null;
  managerApproverId: string | null;
  managerApproverName: string | null;
  memberCount: number;
}

interface User {
  id: string;
  fullName: string;
  email: string;
}

interface UnitsTableProps {
  units: Unit[];
  users: User[];
  canEditUnits: boolean;
  canCreateUnits: boolean;
  canDeleteUnits: boolean;
  canManageLeadershipAssignments: boolean;
  canManageAllUnits: boolean;
}

export function UnitsTable({
  units,
  users,
  canEditUnits,
  canCreateUnits,
  canDeleteUnits,
  canManageLeadershipAssignments,
  canManageAllUnits,
}: UnitsTableProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);

  return (
    <div className="space-y-6">
      <section className="surface-1 rounded-[var(--radius-xl)] border p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
              <Building2 className="h-5 w-5 text-primary" />
              Departman yönetimi
            </h2>
            <p className="text-sm text-muted-foreground">
              Departmanları, sorumlularını ve müdür atamalarını bu alandan yönetin.
            </p>
          </div>
          {canCreateUnits ? (
            <button
              type="button"
              onClick={() => setShowCreateForm((value) => !value)}
              className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-xs)] transition-[filter,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:brightness-95 active:scale-[0.985]"
            >
              <Plus className="h-4 w-4" />
              {showCreateForm ? "Formu kapat" : "Yeni departman"}
            </button>
          ) : null}
        </div>
        <p className="mt-4 text-sm text-muted-foreground">Toplam {units.length} departman kayıtlı.</p>
      </section>

      {canCreateUnits && showCreateForm ? <CreateUnitForm users={users} onCancel={() => setShowCreateForm(false)} /> : null}

      <div className="grid gap-4 xl:grid-cols-2">
        {units.map((unit) => (
          <UnitCard
            key={unit.id}
            unit={unit}
            users={users}
            canEditUnits={canEditUnits}
            canDeleteUnits={canDeleteUnits}
            canManageLeadershipAssignments={canManageLeadershipAssignments}
            canManageAllUnits={canManageAllUnits}
          />
        ))}
        {units.length === 0 ? (
          <div className="surface-1 rounded-[var(--radius-xl)] border p-8 text-center text-sm text-muted-foreground">
            Henüz departman kaydı bulunmuyor.
          </div>
        ) : null}
      </div>
    </div>
  );
}

function CreateUnitForm({ users, onCancel }: { users: User[]; onCancel: () => void }) {
  const [state, action] = useActionState<AdminActionState, FormData>(createUnit, { status: "idle" });

  return (
    <form action={action} className="surface-1 space-y-4 rounded-[var(--radius-xl)] border p-6">
      <h3 className="text-base font-semibold text-foreground">Yeni departman</h3>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Departman adı">
          <input type="text" name="name" required className="native-field" placeholder="Örnek: Finans" />
        </Field>
        <Field label="Departman yöneticisi">
          <select name="managerId" defaultValue="" required className="native-select">
            <option value="">Departman yöneticisi seçin</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.fullName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Müdür">
          <select name="managerApproverId" defaultValue="" className="native-select">
            <option value="">Müdür seçin</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.fullName}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Açıklama">
        <input type="text" name="description" className="native-field" placeholder="Kısa açıklama" />
      </Field>
      <Feedback state={state} />
      <div className="flex gap-3">
        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-xs)] transition-[filter,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:brightness-95 active:scale-[0.985]"
        >
          <Plus className="h-4 w-4" />
          Departmanı kaydet
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-[var(--radius-md)] border border-border/70 px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
        >
          Vazgeç
        </button>
      </div>
    </form>
  );
}

function UnitCard({
  unit,
  users,
  canEditUnits,
  canDeleteUnits,
  canManageLeadershipAssignments,
  canManageAllUnits,
}: {
  unit: Unit;
  users: User[];
  canEditUnits: boolean;
  canDeleteUnits: boolean;
  canManageLeadershipAssignments: boolean;
  canManageAllUnits: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [state, action] = useActionState<AdminActionState, FormData>(updateUnit, { status: "idle" });
  const [deleteState, deleteAction] = useActionState<AdminActionState, FormData>(deleteUnit, { status: "idle" });
  const { requestConfirmation } = useAppShell();

  return (
    <article className="surface-1 rounded-[var(--radius-xl)] border p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/12 text-primary">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-foreground">{unit.name}</h3>
              <p className="text-sm text-muted-foreground">{unit.description || "Açıklama eklenmedi"}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background px-3 py-1 font-medium text-muted-foreground">
              <UserRoundCog className="h-3.5 w-3.5" />
              {unit.managerName ?? "Yönetici atanmadı"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background px-3 py-1 font-medium text-muted-foreground">
              <UserRoundCog className="h-3.5 w-3.5" />
              {unit.managerApproverName ?? "Müdür tanımlanmadı"}
            </span>
            <span className="inline-flex items-center rounded-full border border-border/70 bg-background px-3 py-1 font-medium text-muted-foreground">
              {unit.memberCount} çalışan
            </span>
          </div>
        </div>

        {canEditUnits ? (
          <button
            type="button"
            onClick={() => setIsEditing((value) => !value)}
            className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-border/70 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
          >
            <PencilLine className="h-4 w-4" />
            {isEditing ? "Düzenlemeyi kapat" : "Düzenle"}
          </button>
        ) : null}
      </div>

      {canEditUnits && isEditing ? (
        <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)]">
          <form action={action} className="space-y-4 rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4">
            <input type="hidden" name="unitId" value={unit.id} />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Departman adı">
                <input type="text" name="name" defaultValue={unit.name} required className="native-field" />
              </Field>
              {canManageLeadershipAssignments ? (
                <>
                  <Field label="Departman yöneticisi">
                    <select name="managerId" defaultValue={unit.managerId ?? ""} required className="native-select">
                      <option value="">Departman yöneticisi seçin</option>
                      {users.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.fullName}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Müdür">
                    <select name="managerApproverId" defaultValue={unit.managerApproverId ?? ""} className="native-select">
                      <option value="">Müdür seçin</option>
                      {users.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.fullName}
                        </option>
                      ))}
                    </select>
                  </Field>
                </>
              ) : (
                <>
                  <Field label="Departman yöneticisi">
                    <input type="text" value={unit.managerName ?? "Yönetici atanmadı"} readOnly className="native-field opacity-80" />
                  </Field>
                  <Field label="Müdür">
                    <input type="text" value={unit.managerApproverName ?? "Müdür tanımlanmadı"} readOnly className="native-field opacity-80" />
                  </Field>
                </>
              )}
            </div>
            <Field label="Açıklama">
              <input type="text" name="description" defaultValue={unit.description ?? ""} className="native-field" />
            </Field>
            <Feedback state={state} />
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-xs)] transition-[filter,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:brightness-95 active:scale-[0.985]"
              >
                <PencilLine className="h-4 w-4" />
                Kaydet
              </button>
            </div>
          </form>

          {canDeleteUnits ? (
            <form action={deleteAction} className="space-y-3 rounded-[var(--radius-lg)] border border-rose-200 bg-rose-50 p-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-rose-800">Departmanı sil</p>
                <p className="text-xs leading-5 text-rose-700">
                  Bu işlem kalıcıdır. Bağlı kayıt veya kullanıcı varsa sistem silmeye izin vermez.
                </p>
              </div>
              <input type="hidden" name="unitId" value={unit.id} />
              <button
                type="submit"
                onClick={(event) => {
                  event.preventDefault();
                  requestConfirmation({
                    title: "Departman silinsin mi?",
                    message: `${unit.name} departmanı kalıcı olarak silinecek. Bağlı kayıtlar varsa işlem zaten engellenecek.`,
                    confirmLabel: "Departmanı sil",
                    variant: "destructive",
                    onConfirm: () => HTMLFormElement.prototype.submit.call(event.currentTarget.form!),
                  });
                }}
                className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-rose-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-rose-700"
              >
                <Trash2 className="h-4 w-4" />
                Departmanı sil
              </button>
              <Feedback state={deleteState} />
            </form>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm text-foreground">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

function Feedback({ state }: { state: AdminActionState }) {
  if (state.status === "success") {
    return <p className="text-sm text-emerald-600">{state.message}</p>;
  }

  if (state.status === "error") {
    return <p className="text-sm text-rose-600">{state.message}</p>;
  }

  return null;
}
