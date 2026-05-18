"use client";

import { useActionState, useState } from "react";
import { UserRole } from "@prisma/client";
import { BadgeCheck, BriefcaseBusiness, ChevronDown, KeyRound, Mail, PencilLine, Plus, Shield, Trash2, UserCog, UserRound } from "lucide-react";
import {
  createUser,
  deleteUser,
  setUserPassword,
  transferUserAssignments,
  toggleUserActive,
  updateDirectorApprover,
  updateUserProfile,
  updateUnitManagerApprover,
  AdminActionState,
} from "@/app/actions/admin";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useUiConfig } from "@/components/ui-config-provider";
import { useAppShell } from "@/components/app-shell";

interface User {
  id: string;
  fullName: string;
  email: string;
  windowsUsername: string | null;
  hasLocalPassword: boolean;
  role: UserRole;
  isActive: boolean;
  unitId: string | null;
  unitName: string | null;
  managedUnitName: string | null;
  supervisorId: string | null;
  supervisorName: string | null;
  unitManagerApproverId: string | null;
  unitManagerApproverName: string | null;
  managerApproverId: string | null;
  managerApproverName: string | null;
  directorApproverId: string | null;
  directorApproverName: string | null;
  requestedTicketCount: number;
  assignedTicketCount: number;
  targetTicketCount: number;
  deviceCount: number;
  processStepCount: number;
  taskCount: number;
  createdAt: string;
}

interface Department {
  id: string;
  name: string;
  managerApproverId?: string | null;
  managerApproverName?: string | null;
}

interface UsersTableProps {
  users: User[];
  units: Department[];
  directorApproverId: string | null;
  directorApproverName: string | null;
  totalCount: number;
  canCreateUsers: boolean;
  canEditUsers: boolean;
  canToggleUserActive: boolean;
  canDeleteUsers: boolean;
  canResetPasswords: boolean;
}

export function UsersTable({
  users,
  units,
  directorApproverId,
  directorApproverName,
  totalCount,
  canCreateUsers,
  canEditUsers,
  canToggleUserActive,
  canDeleteUsers,
  canResetPasswords,
}: UsersTableProps) {
  const { labels } = useUiConfig();
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");
  const [showCreateForm, setShowCreateForm] = useState(false);

  const filteredUsers = users.filter((user) => {
    const searchValue = searchTerm.toLowerCase();
    const matchesSearch =
      searchTerm === "" ||
      user.fullName.toLowerCase().includes(searchValue) ||
      user.email.toLowerCase().includes(searchValue) ||
      (user.windowsUsername?.toLowerCase() ?? "").includes(searchValue) ||
      (user.unitName?.toLowerCase() ?? "").includes(searchValue);
    const matchesRole = roleFilter === "" || user.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  return (
    <div className="space-y-6">
      <section className="surface-1 rounded-[var(--radius-xl)] border p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
              <UserCog className="h-5 w-5 text-primary" />
              Kullanıcı yönetimi
            </h2>
            <p className="text-sm text-muted-foreground">
              Hesapları, rollerini ve departman bağlantılarını bu alandan yönetin.
            </p>
          </div>
          {canCreateUsers ? (
            <button
              type="button"
              onClick={() => setShowCreateForm((value) => !value)}
              className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-xs)] transition-[filter,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:brightness-95 active:scale-[0.985]"
            >
              <Plus className="h-4 w-4" />
              {showCreateForm ? "Formu kapat" : "Yeni kullanıcı ekle"}
            </button>
          ) : null}
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_220px_auto]">
          <input
            type="text"
            placeholder="Ad, e-posta, kullanıcı adı veya departman ara"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            className="native-field"
          />
          <select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as UserRole | "")}
            className="native-select"
          >
            <option value="">Tüm roller</option>
            <option value={UserRole.USER}>{labels.userRole[UserRole.USER]}</option>
            <option value={UserRole.MANAGER}>{labels.userRole[UserRole.MANAGER]}</option>
            <option value={UserRole.UNIT_MANAGER}>{labels.userRole[UserRole.UNIT_MANAGER]}</option>
            <option value={UserRole.DIRECTOR}>{labels.userRole[UserRole.DIRECTOR]}</option>
            <option value={UserRole.ADMIN}>{labels.userRole[UserRole.ADMIN]}</option>
          </select>
          <div className="flex items-center justify-start rounded-[var(--radius-md)] border border-border/70 px-4 py-2 text-sm text-muted-foreground">
            Toplam {totalCount} kullanıcı, listede {filteredUsers.length} kayıt
          </div>
        </div>
      </section>

      {canCreateUsers && showCreateForm ? <CreateUserForm users={users} units={units} /> : null}

      {canEditUsers ? (
        <ApprovalAssignmentsPanel
          users={users.filter((user) => user.isActive)}
          units={units}
          directorApproverId={directorApproverId}
          directorApproverName={directorApproverName}
        />
      ) : null}

      <div className="space-y-4">
        {filteredUsers.map((user) => (
          <UserCard
            key={user.id}
            user={user}
            users={users}
            units={units}
            canEditUsers={canEditUsers}
            canToggleUserActive={canToggleUserActive}
            canDeleteUsers={canDeleteUsers}
            canResetPasswords={canResetPasswords}
          />
        ))}
        {filteredUsers.length === 0 ? (
          <div className="surface-1 rounded-[var(--radius-xl)] border p-8 text-center text-sm text-muted-foreground">
            Filtrelere uyan kullanıcı bulunamadı.
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ApprovalAssignmentsPanel({
  users,
  units,
  directorApproverId,
  directorApproverName,
}: {
  users: User[];
  units: Department[];
  directorApproverId: string | null;
  directorApproverName: string | null;
}) {
  const [directorState, directorAction] = useActionState<AdminActionState, FormData>(updateDirectorApprover, { status: "idle" });
  const [selectedUnitId, setSelectedUnitId] = useState(units[0]?.id ?? "");
  const selectedUnit = units.find((unit) => unit.id === selectedUnitId) ?? units[0] ?? null;

  return (
    <section className="surface-1 rounded-[var(--radius-xl)] border p-5">
      <div className="space-y-1">
        <h3 className="text-base font-semibold text-foreground">Onay makamları</h3>
        <p className="text-sm text-muted-foreground">
          Direktör ve departman müdürü atamalarını tek alandan güncelleyin.
        </p>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(320px,420px)_minmax(0,1fr)]">
        <form action={directorAction} className="rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">Direktör</p>
            <p className="text-xs text-muted-foreground">
              Şu an: {directorApproverName ?? "Tanımlanmadı"}
            </p>
          </div>
          <div className="mt-3 space-y-3">
            <Field label="Direktör kullanıcısı">
              <select name="directorApproverId" defaultValue={directorApproverId ?? ""} className="native-select">
                <option value="">Direktör seçin</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName}
                  </option>
                ))}
              </select>
            </Field>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-xs)] transition-[filter,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:brightness-95 active:scale-[0.985]"
            >
              Kaydet
            </button>
            <ActionFeedback state={directorState} />
          </div>
        </form>

        <div className="rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">Departman müdürleri</p>
            <p className="text-xs text-muted-foreground">
              Her departman için tek müdür seçilir ve ilgili tüm kullanıcılara otomatik uygulanır.
            </p>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
            <Field label="Departman">
              <select
                value={selectedUnitId}
                onChange={(event) => setSelectedUnitId(event.target.value)}
                className="native-select"
              >
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
            </Field>
            <div>
              {selectedUnit ? <UnitManagerApproverRow unit={selectedUnit} users={users} /> : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function UnitManagerApproverRow({
  unit,
  users,
}: {
  unit: Department;
  users: User[];
}) {
  const [state, action] = useActionState<AdminActionState, FormData>(updateUnitManagerApprover, { status: "idle" });

  return (
    <form action={action} className="rounded-[var(--radius-md)] border border-border/70 bg-card/70 p-3">
      <input type="hidden" name="unitId" value={unit.id} />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] lg:items-end">
        <div>
          <p className="text-sm font-medium text-foreground">{unit.name}</p>
          <p className="text-xs text-muted-foreground">
            Şu an: {unit.managerApproverName ?? "Tanımlanmadı"}
          </p>
        </div>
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
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border/70 px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
        >
          Kaydet
        </button>
      </div>
      <div className="mt-2">
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

function CreateUserForm({ users, units }: { users: User[]; units: Department[] }) {
  const { labels } = useUiConfig();
  const [state, action] = useActionState<AdminActionState, FormData>(createUser, { status: "idle" });

  return (
    <form action={action} className="surface-1 space-y-5 rounded-[var(--radius-xl)] border p-6">
      <div className="space-y-1">
        <h3 className="text-base font-semibold text-foreground">Yeni kullanıcı kaydı</h3>
        <p className="text-sm text-muted-foreground">
          Temel hesap bilgileriyle yeni kullanıcı kaydı oluşturun.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Tam isim">
          <input type="text" name="fullName" required className="native-field" placeholder="Ornek: Ahmet Yilmaz" />
        </Field>
        <Field label="E-posta">
          <input type="email" name="email" required className="native-field" placeholder="ad.soyad@firma.local" />
        </Field>
        <Field label="Kullanıcı adı">
          <input type="text" name="windowsUsername" className="native-field" placeholder="Giriş için kullanılabilir" />
        </Field>
        <Field label="İlk şifre">
          <input type="password" name="password" required className="native-field" placeholder="En az 4 karakter" />
        </Field>
        <Field label="Rol">
          <select name="role" defaultValue={UserRole.USER} className="native-select">
            <option value={UserRole.USER}>{labels.userRole[UserRole.USER]}</option>
            <option value={UserRole.MANAGER}>{labels.userRole[UserRole.MANAGER]}</option>
            <option value={UserRole.UNIT_MANAGER}>{labels.userRole[UserRole.UNIT_MANAGER]}</option>
            <option value={UserRole.DIRECTOR}>{labels.userRole[UserRole.DIRECTOR]}</option>
            <option value={UserRole.ADMIN}>{labels.userRole[UserRole.ADMIN]}</option>
          </select>
        </Field>
        <Field label="Departman">
          <select name="unitId" defaultValue="" className="native-select">
            <option value="">Departman seçin</option>
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Üst yönetici">
          <select name="supervisorId" defaultValue="" className="native-select">
            <option value="">Üst yönetici seçin</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.fullName}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <ActionFeedback state={state} />

      <div className="flex justify-end">
        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-xs)] transition-[filter,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:brightness-95 active:scale-[0.985]"
        >
          <Plus className="h-4 w-4" />
          Kullanıcıyı kaydet
        </button>
      </div>
    </form>
  );
}

function UserCard({
  user,
  users,
  units,
  canEditUsers,
  canToggleUserActive,
  canDeleteUsers,
  canResetPasswords,
}: {
  user: User;
  users: User[];
  units: Department[];
  canEditUsers: boolean;
  canToggleUserActive: boolean;
  canDeleteUsers: boolean;
  canResetPasswords: boolean;
}) {
  const { labels } = useUiConfig();
  const [isExpanded, setIsExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showPasswordPanel, setShowPasswordPanel] = useState(false);
  const [showDeletePanel, setShowDeletePanel] = useState(false);
  const [profileState, profileAction] = useActionState<AdminActionState, FormData>(updateUserProfile, { status: "idle" });
  const [passwordState, passwordAction] = useActionState<AdminActionState, FormData>(setUserPassword, { status: "idle" });
  const [deleteState, deleteAction] = useActionState<AdminActionState, FormData>(deleteUser, { status: "idle" });
  const [, activeAction] = useActionState<AdminActionState, FormData>(toggleUserActive, { status: "idle" });
  const { requestConfirmation } = useAppShell();
  const transferableCount =
    user.requestedTicketCount +
    user.assignedTicketCount +
    user.targetTicketCount +
    user.deviceCount +
    user.processStepCount +
    user.taskCount;

  return (
    <article className="surface-1 rounded-[var(--radius-xl)] border p-5">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/12 text-primary">
              <UserRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-foreground">{user.fullName}</h3>
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-4 w-4" />
                  {user.email}
                </span>
                {user.windowsUsername ? (
                  <span className="inline-flex items-center gap-1">
                    <Shield className="h-4 w-4" />
                    {user.windowsUsername}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <Tag icon={<BadgeCheck className="h-3.5 w-3.5" />} label={labels.userRole[user.role]} />
            <Tag icon={<BriefcaseBusiness className="h-3.5 w-3.5" />} label={user.unitName ?? "Departman tanımsız"} />
            <Tag icon={<UserCog className="h-3.5 w-3.5" />} label={user.supervisorName ?? "Üst yönetici tanımsız"} />
            <Tag icon={<KeyRound className="h-3.5 w-3.5" />} label={user.hasLocalPassword ? "Parola tanımlı" : "Parola bekliyor"} />
            {user.unitManagerApproverName ? <Tag icon={<UserCog className="h-3.5 w-3.5" />} label={`Birim onayı: ${user.unitManagerApproverName}`} /> : null}
            {user.managerApproverName ? <Tag icon={<UserCog className="h-3.5 w-3.5" />} label={`Müdür: ${user.managerApproverName}`} /> : null}
            {user.directorApproverName ? <Tag icon={<UserCog className="h-3.5 w-3.5" />} label={`Direktör: ${user.directorApproverName}`} /> : null}
            {transferableCount > 0 ? <Tag icon={<BriefcaseBusiness className="h-3.5 w-3.5" />} label={`Aktarılabilir kayıt: ${transferableCount}`} /> : null}
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 font-medium ${
                user.isActive ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"
              }`}
            >
              {user.isActive ? "Aktif hesap" : "Pasif hesap"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIsExpanded((value) => !value)}
            className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-border/70 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
            {isExpanded ? "Detayları gizle" : "Detayları göster"}
          </button>
          {canEditUsers ? (
            <button
              type="button"
              onClick={() => {
                setIsExpanded(true);
                setIsEditing((value) => !value);
              }}
              className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-border/70 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
            >
              <PencilLine className="h-4 w-4" />
              {isEditing ? "Düzenlemeyi kapat" : "Düzenle"}
            </button>
          ) : null}
          {canToggleUserActive ? (
            <form action={activeAction}>
              <input type="hidden" name="userId" value={user.id} />
              <input type="hidden" name="isActive" value={(!user.isActive).toString()} />
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-border/70 px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
              >
                <Shield className="h-4 w-4" />
                {user.isActive ? "Pasife al" : "Aktifleştir"}
              </button>
            </form>
          ) : null}
        </div>
      </div>

      {isExpanded ? (
        <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
          {canEditUsers && isEditing ? (
            <form action={profileAction} className="space-y-4 rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4">
              <input type="hidden" name="userId" value={user.id} />
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Tam isim">
                  <input type="text" name="fullName" defaultValue={user.fullName} required className="native-field" />
                </Field>
                <Field label="E-posta">
                  <input type="email" name="email" defaultValue={user.email} required className="native-field" />
                </Field>
                <Field label="Kullanıcı adı">
                  <input type="text" name="windowsUsername" defaultValue={user.windowsUsername ?? ""} className="native-field" />
                </Field>
                <Field label="Rol">
                  <select name="role" defaultValue={user.role} className="native-select">
                    <option value={UserRole.USER}>{labels.userRole[UserRole.USER]}</option>
                    <option value={UserRole.MANAGER}>{labels.userRole[UserRole.MANAGER]}</option>
                    <option value={UserRole.UNIT_MANAGER}>{labels.userRole[UserRole.UNIT_MANAGER]}</option>
                    <option value={UserRole.DIRECTOR}>{labels.userRole[UserRole.DIRECTOR]}</option>
                    <option value={UserRole.ADMIN}>{labels.userRole[UserRole.ADMIN]}</option>
                  </select>
                </Field>
                <Field label="Departman">
                  <select name="unitId" defaultValue={user.unitId ?? ""} className="native-select">
                    <option value="">Departman seçin</option>
                    {units.map((unit) => (
                      <option key={unit.id} value={unit.id}>
                        {unit.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Üst yönetici">
                  <select name="supervisorId" defaultValue={user.supervisorId ?? ""} className="native-select">
                    <option value="">Üst yönetici seçin</option>
                    {users
                      .filter((candidate) => candidate.id !== user.id)
                      .map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.fullName}
                        </option>
                      ))}
                  </select>
                </Field>
              </div>
              <ActionFeedback state={profileState} />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-xs)] transition-[filter,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:brightness-95 active:scale-[0.985]"
                >
                  <PencilLine className="h-4 w-4" />
                  Bilgileri kaydet
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4">
              <p className="text-sm font-medium text-foreground">Kullanıcı özeti</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Bu kullanıcı için işlem yapmak isterseniz `Düzenle` ile detay alanını açın.
              </p>
            </div>
          )}

          <div className="space-y-4 rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4">
            {canResetPasswords ? (
                <button
                  type="button"
                  onClick={() => setShowPasswordPanel((value) => !value)}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-border/70 px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
                >
                  <KeyRound className="h-4 w-4" />
                  {showPasswordPanel ? "Parola alanını gizle" : "Parola işlemleri"}
                </button>
              ) : null}

            {canResetPasswords && showPasswordPanel ? (
              <form action={passwordAction} className="space-y-3 rounded-[var(--radius-md)] border border-border/70 bg-card/70 p-4">
                <input type="hidden" name="userId" value={user.id} />
                <Field label="Yeni parola">
                  <input type="password" name="password" className="native-field" placeholder="En az 4 karakter" />
                </Field>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-border/70 px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
                >
                  <KeyRound className="h-4 w-4" />
                  Parolayı güncelle
                </button>
                <ActionFeedback state={passwordState} />
              </form>
            ) : null}

            {canDeleteUsers ? (
              <div className="flex flex-wrap gap-2">
                {transferableCount > 0 ? (
                  <TransferAssignmentsDialog user={user} users={users} />
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowDeletePanel((value) => !value)}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-rose-300/50 px-4 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-500/10 dark:text-rose-300"
                >
                  <Trash2 className="h-4 w-4" />
                  {showDeletePanel ? "Silme alanını gizle" : "Kalıcı silme"}
                </button>
              </div>
              ) : null}

            {canDeleteUsers && showDeletePanel ? (
              <form action={deleteAction} className="space-y-3 rounded-[var(--radius-md)] border border-rose-500/20 bg-rose-500/10 p-4">
                <input type="hidden" name="userId" value={user.id} />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">Kalıcı silme</p>
                  <p className="text-xs leading-5 text-rose-700/90 dark:text-rose-200">
                    Sistemde kayda bağlı olmayan kullanıcılar silinebilir. Bağlı kayıt varsa sistem sizi pasife alma yönünde uyarır.
                  </p>
                </div>
                <button
                  type="submit"
                  onClick={(event) => {
                    event.preventDefault();
                    requestConfirmation({
                      title: "Kullanıcı silinsin mi?",
                      message: `${user.fullName} kullanıcısı kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
                      confirmLabel: "Kullanıcıyı sil",
                      variant: "destructive",
                      onConfirm: () => HTMLFormElement.prototype.submit.call(event.currentTarget.form!),
                    });
                  }}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-rose-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-rose-700"
                >
                  <Trash2 className="h-4 w-4" />
                  Kullanıcıyı sil
                </button>
                <ActionFeedback state={deleteState} />
              </form>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

function TransferAssignmentsDialog({
  user,
  users,
}: {
  user: User;
  users: User[];
}) {
  const [state, action] = useActionState<AdminActionState, FormData>(transferUserAssignments, { status: "idle" });
  const eligibleUsers = users.filter((candidate) => candidate.id !== user.id && candidate.isActive);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-amber-300/50 px-4 py-2 text-sm font-medium text-amber-700 transition hover:bg-amber-500/10 dark:text-amber-300"
        >
          <BriefcaseBusiness className="h-4 w-4" />
          Kayıt devri
        </button>
      </DialogTrigger>
      <DialogContent className="w-[min(760px,calc(100vw-2rem))] border-border bg-background p-0">
        <div className="space-y-5 bg-background p-6">
          <DialogHeader>
            <DialogTitle>Kayıt devri</DialogTitle>
            <DialogDescription>
              {user.fullName} kullanıcısına bağlı kayıtları ve aktif işleri başka bir kullanıcıya aktarın.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <SummaryCard label="Açtığı kayıt" value={user.requestedTicketCount} />
            <SummaryCard label="Atanmış kayıt" value={user.assignedTicketCount} />
            <SummaryCard label="Hedef kayıt" value={user.targetTicketCount} />
            <SummaryCard label="Cihaz" value={user.deviceCount} />
            <SummaryCard label="Açık adım" value={user.processStepCount} />
            <SummaryCard label="Açık görev" value={user.taskCount} />
          </div>

          <div className="rounded-[var(--radius-lg)] border border-border/70 bg-card p-4 text-sm text-muted-foreground">
            Bu işlem açılmış kayıtları, atanmış işleri, cihaz sahipliğini ve açık süreç adımlarını yeni kullanıcıya taşır. Yönetim ilişkileri ayrı değerlendirilir.
          </div>

          <form action={action} className="space-y-4">
            <input type="hidden" name="sourceUserId" value={user.id} />
            <Field label="Aktarılacak kullanıcı">
              <select name="targetUserId" defaultValue="" className="native-select" required>
                <option value="">Kullanıcı seçin</option>
                {eligibleUsers.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.fullName} {candidate.unitName ? `- ${candidate.unitName}` : ""}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-xs)] transition-[filter,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:brightness-95 active:scale-[0.985]"
              >
                <BriefcaseBusiness className="h-4 w-4" />
                Kayıtları aktar
              </button>
              <ActionFeedback state={state} />
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border/70 bg-background/70 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-foreground">{value}</p>
    </div>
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

function Tag({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background px-3 py-1 font-medium text-muted-foreground">
      {icon}
      {label}
    </span>
  );
}

function ActionFeedback({ state }: { state: AdminActionState }) {
  if (state.status === "success") {
    return <p className="text-sm text-emerald-600">{state.message}</p>;
  }

  if (state.status === "error") {
    return <p className="text-sm text-rose-600">{state.message}</p>;
  }

  return null;
}
