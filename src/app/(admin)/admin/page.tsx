import { redirect } from "next/navigation";
import Link from "next/link";
import { ApprovalRole, UserRole } from "@prisma/client";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { UsersTable } from "@/components/admin/users-table";
import { UnitsTable } from "@/components/admin/units-table";
import { WorkflowDefinitionsTable } from "@/components/admin/workflow-definitions-table";
import { OperationTypesTable } from "@/components/admin/operation-types-table";
import { ServiceTargetPoliciesTable } from "@/components/admin/service-target-policies-table";
import { RolePermissionsPanel } from "@/components/admin/role-permissions-panel";
import { BulkImportPanel } from "@/components/admin/bulk-import-panel";
import { AppSettingsPanel } from "@/components/admin/app-settings-panel";
import { IntegrationSettingsPanel } from "@/components/admin/integration-settings-panel";
import { getReportOptions } from "@/lib/reporting";
import { MotionPage, MotionSection } from "@/components/motion-system";
import { getEmailSettingsView, getArventoSettingsView } from "@/lib/app-settings";
import { timeAsync } from "@/lib/performance-monitor";
import { getUiConfigFromSettings } from "@/lib/ui-config";
import { getRolePermissionMatrix, roleHasPermission } from "@/lib/role-permissions";

async function requireAdminAccess() {
  const session = await getAuthSession();
  if (!session?.user?.id) redirect("/api/auth/signin");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, fullName: true, unitId: true, managedUnit: { select: { id: true, name: true } } },
  });

  if (!user || !(await roleHasPermission(user.role, "admin.access"))) {
    redirect("/");
  }

  return user;
}

async function getSettingsData(actorRole: UserRole, actorId: string | null, managedUnitId: string | null, actorUnitId: string | null) {
  const scopeUnitId =
    actorRole === UserRole.UNIT_MANAGER
      ? managedUnitId ?? actorUnitId
      : actorRole === UserRole.MANAGER
        ? actorUnitId
        : null;
  const isUnitScopedActor = actorRole === UserRole.UNIT_MANAGER || actorRole === UserRole.MANAGER;
  const scopedUnitId = isUnitScopedActor ? scopeUnitId ?? "__missing_unit_scope__" : null;

  const [users, units, groups, definitions, operationTypes, serviceTargetPolicies, reportOptions, emailSettings, arventoSettings, rolePermissionMatrix] = await Promise.all([
    prisma.user.findMany({
      where: scopedUnitId ? { unitId: scopedUnitId } : undefined,
      include: {
        unit: {
          select: {
            id: true,
            name: true,
            managerId: true,
            manager: { select: { id: true, fullName: true } },
            managerApproverId: true,
            managerApprover: { select: { id: true, fullName: true } },
          },
        },
        managedUnit: { select: { id: true, name: true } },
        supervisor: { select: { id: true, fullName: true } },
        approvalLines: {
          include: {
            approver: { select: { id: true, fullName: true } },
          },
        },
        _count: {
          select: {
            requestedTickets: true,
            assignedTickets: true,
            targetTickets: true,
            devices: true,
            processSteps: true,
            tasks: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.unit.findMany({
      where: scopedUnitId ? { id: scopedUnitId } : undefined,
      include: {
        manager: { select: { id: true, fullName: true, email: true } },
        managerApprover: { select: { id: true, fullName: true, email: true } },
        _count: { select: { members: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.issueGroup.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
    prisma.issueTemplate.findMany({
      include: {
        group: { select: { name: true } },
        defaultUnit: { select: { id: true, name: true } },
        approvalSteps: {
          orderBy: { sortOrder: "asc" },
        },
      },
      orderBy: [{ groupId: "asc" }, { sortOrder: "asc" }],
    }),
    prisma.operationType.findMany({
      where: scopedUnitId
        ? {
            OR: [{ unitId: scopedUnitId }, { unitId: null }],
          }
        : undefined,
      include: {
        unit: { select: { name: true } },
        issueTemplate: { select: { title: true } },
      },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    }),
    prisma.serviceTargetPolicy.findMany({
      where: scopedUnitId
        ? {
            OR: [{ unitId: scopedUnitId }, { unitId: null }],
          }
        : undefined,
      include: {
        unit: { select: { name: true } },
        issueTemplate: { select: { title: true } },
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    getReportOptions({ role: actorRole, actorId: actorId ?? "", managedUnitId }),
    isUnitScopedActor ? Promise.resolve(null) : getEmailSettingsView(),
    isUnitScopedActor ? Promise.resolve(null) : getArventoSettingsView(),
    actorRole === UserRole.ADMIN ? getRolePermissionMatrix() : Promise.resolve([]),
  ]);

  return {
    actorRole,
    actorId,
    users: users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      windowsUsername: u.windowsUsername,
      hasLocalPassword: Boolean(u.passwordHash),
      role: u.role,
      isActive: u.isActive,
      unitId: u.unitId,
      unitName: u.unit?.name || null,
      managedUnitName: u.managedUnit?.name || null,
      supervisorId: u.supervisorId,
      supervisorName: u.supervisor?.fullName || null,
      unitManagerApproverId: u.unit?.managerId ?? null,
      unitManagerApproverName: u.unit?.manager?.fullName ?? null,
      managerApproverId: u.unit?.managerApproverId ?? null,
      managerApproverName: u.unit?.managerApprover?.fullName ?? null,
      directorApproverId: emailSettings?.directorApproverId ?? null,
      directorApproverName: emailSettings?.directorApproverName ?? null,
      requestedTicketCount: u._count.requestedTickets,
      assignedTicketCount: u._count.assignedTickets,
      targetTicketCount: u._count.targetTickets,
      deviceCount: u._count.devices,
      processStepCount: u._count.processSteps,
      taskCount: u._count.tasks,
      createdAt: u.createdAt.toISOString(),
    })),
    unitOptions: users
      .filter((user) => user.isActive)
      .map((user) => ({
        id: user.id,
        fullName: user.fullName,
        email: user.email,
      })),
    units: units.map((u) => ({
      id: u.id,
      name: u.name,
      description: u.description,
      managerId: u.managerId,
      managerName: u.manager?.fullName || null,
      managerApproverId: u.managerApproverId,
      managerApproverName: u.managerApprover?.fullName || null,
      memberCount: u._count.members,
    })),
    workflows: definitions.map((definition) => ({
      id: definition.id,
      title: definition.title,
      description: definition.description,
      requestCategoryKey: definition.requestCategoryKey,
      serviceAreaKey: definition.serviceAreaKey,
      groupId: definition.groupId,
      groupName: definition.group.name,
      requestClass: definition.requestClass,
      requiresApproval: definition.requiresApproval,
      approvalLevels: definition.approvalLevels,
      approvalRoles: definition.approvalSteps.map((step) => step.role as ApprovalRole),
      defaultAssigneeId: definition.defaultAssigneeId,
      defaultUnitId: definition.defaultUnitId,
      defaultUnitName: definition.defaultUnit?.name ?? null,
      sortOrder: definition.sortOrder,
    })),
    issueGroups: groups.map((group) => ({
      id: group.id,
      key: group.key,
      name: group.name,
      description: group.description,
      sortOrder: group.sortOrder,
    })),
    workflowUsers: users
      .filter((user) => user.isActive && user.role !== UserRole.ADMIN)
      .map((user) => ({
        id: user.id,
        fullName: user.fullName,
      })),
    workflowUnits: units.map((unit) => ({
      id: unit.id,
      name: unit.name,
    })),
    operationTypes: operationTypes.map((operationType) => ({
      id: operationType.id,
      code: operationType.code,
      label: operationType.label,
      description: operationType.description,
      unitId: operationType.unitId,
      unitName: operationType.unit?.name ?? null,
      requestClass: operationType.requestClass,
      issueTemplateId: operationType.issueTemplateId,
      issueTemplateTitle: operationType.issueTemplate?.title ?? null,
      allowedNextStatus: operationType.allowedNextStatus,
      requiresNote: operationType.requiresNote,
      isActive: operationType.isActive,
      sortOrder: operationType.sortOrder,
    })),
    operationUnits: units.map((unit) => ({
      id: unit.id,
      name: unit.name,
    })),
    operationTemplates: definitions.map((definition) => ({
      id: definition.id,
      title: definition.title,
      groupName: definition.group.name,
    })),
    serviceTargetPolicies: serviceTargetPolicies.map((policy) => ({
      id: policy.id,
      name: policy.name,
      description: policy.description,
      unitId: policy.unitId,
      unitName: policy.unit?.name ?? null,
      issueTemplateId: policy.issueTemplateId,
      issueTemplateTitle: policy.issueTemplate?.title ?? null,
      requestClass: policy.requestClass,
      priority: policy.priority,
      metric: policy.metric,
      targetMinutes: policy.targetMinutes,
      warningMinutes: policy.warningMinutes,
      pauseOnWaiting: policy.pauseOnWaiting,
      isActive: policy.isActive,
      sortOrder: policy.sortOrder,
    })),
    appSettingUsers: users
      .filter((user) => user.isActive)
      .map((user) => ({
        id: user.id,
        fullName: user.fullName,
      })),
    appSettingUnits: units.map((unit) => ({
      id: unit.id,
      name: unit.name,
    })),
    uiConfig: getUiConfigFromSettings({
      requestCategoriesJson: emailSettings?.requestCategoriesJson ?? null,
      serviceAreasJson: emailSettings?.serviceAreasJson ?? null,
      uiLabelsJson: emailSettings?.uiLabelsJson ?? null,
    }),
    reportOptions,
    emailSettings,
    arventoSettings,
    rolePermissionMatrix,
  };
}

const tabs = [
  { id: "users", label: "Kullanıcılar" },
  { id: "units", label: "Departmanlar" },
  { id: "workflows", label: "Kategoriler ve akışlar" },
  { id: "operation-types", label: "İşlem adımları" },
  { id: "service-targets", label: "Hizmet hedefleri" },
  { id: "bulk-import", label: "İçe aktarma" },
  { id: "role-permissions", label: "Rol yetkileri" },
  { id: "app-settings", label: "Uygulama ayarları" },
  { id: "integrations", label: "Entegrasyonlar" },
] as const;

type SettingsTab = (typeof tabs)[number]["id"];

const tabDescriptions: Record<SettingsTab, { title: string; description: string }> = {
  users: {
    title: "Kullanıcılar",
    description: "Hesapları, rollerini ve onay makamı atamalarını bu alandan yönetin.",
  },
  units: {
    title: "Departmanlar",
    description: "Departman yapısını, sorumluları ve müdür atamalarını güncel tutun.",
  },
  workflows: {
    title: "Kategoriler ve akışlar",
    description: "Kayıt gruplarını, kategorileri ve onay adımlarını aynı yerden yönetin.",
  },
  "operation-types": {
    title: "İşlem adımları",
    description: "Kayıt üzerinde kullanılacak işlem seçeneklerini ve hedef durumlarını tanımlayın.",
  },
  "service-targets": {
    title: "Hizmet hedefleri",
    description: "Birim ve talep türü bazında ilk müdahale ile tamamlama sürelerini yönetin.",
  },
  "bulk-import": {
    title: "İçe aktarma",
    description: "Excel şablonlarıyla yüksek adetli tanımları güvenli biçimde sisteme alın.",
  },
  "role-permissions": {
    title: "Rol yetkileri",
    description: "Hangi rolün hangi yönetim alanına erişeceğini ekrandan yönetin.",
  },
  "app-settings": {
    title: "Uygulama ayarları",
    description: "Oturum süresi, bildirim gönderimi ve mail şablonlarını yönetin.",
  },
  integrations: {
    title: "Entegrasyonlar",
    description: "Harici servis bağlantılarını ve entegrasyon ayarlarını bu alandan yönetin.",
  },
};

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await timeAsync("admin.require-access", () => requireAdminAccess());
  const params = (await searchParams) ?? {};
  const requestedTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  if (requestedTab === "reports") {
    const nextParams = new URLSearchParams();

    for (const [key, value] of Object.entries(params)) {
      if (key === "tab" || typeof value === "undefined") continue;
      nextParams.set(key, Array.isArray(value) ? value[0] : value);
    }

    redirect(nextParams.size > 0 ? `/reports?${nextParams.toString()}` : "/reports");
  }
  const actorId = await getActorId();
  const data = await timeAsync(
    "admin.settings-data",
    () => getSettingsData(user.role, actorId, user.managedUnit?.id ?? null, user.unitId),
    { role: user.role }
  );
  const [
    canManageUsersTab,
    canManageUnitsTab,
    canManageWorkflowsTab,
    canManageOperationTypesTab,
    canManageServiceTargetsTab,
    canManageAppSettingsTab,
  ] = await Promise.all([
    roleHasPermission(data.actorRole, "users.manage"),
    roleHasPermission(data.actorRole, "units.manage"),
    roleHasPermission(data.actorRole, "workflows.manage"),
    roleHasPermission(data.actorRole, "operation-types.manage"),
    roleHasPermission(data.actorRole, "service-targets.manage"),
    roleHasPermission(data.actorRole, "app-settings.manage"),
  ]);
  const allowedTabs: SettingsTab[] = [
    ...(canManageUsersTab ? (["users"] as const) : []),
    ...(canManageUnitsTab ? (["units"] as const) : []),
    ...(canManageWorkflowsTab ? (["workflows"] as const) : []),
    ...(canManageOperationTypesTab ? (["operation-types"] as const) : []),
    ...(canManageServiceTargetsTab ? (["service-targets"] as const) : []),
    ...(data.actorRole === UserRole.ADMIN ? (["bulk-import"] as const) : []),
    ...(data.actorRole === UserRole.ADMIN ? (["role-permissions"] as const) : []),
    ...(canManageAppSettingsTab ? (["app-settings", "integrations"] as const) : []),
  ];
  const activeTab: SettingsTab =
    requestedTab === "users" ||
    requestedTab === "units" ||
    requestedTab === "workflows" ||
    requestedTab === "operation-types" ||
    requestedTab === "service-targets" ||
    requestedTab === "bulk-import" ||
    requestedTab === "role-permissions" ||
    requestedTab === "app-settings" ||
    requestedTab === "integrations"
      ? (allowedTabs.includes(requestedTab) ? requestedTab : allowedTabs[0] ?? "service-targets")
      : allowedTabs[0] ?? "service-targets";
  const activeTabMeta = tabDescriptions[activeTab];

  return (
    <MotionPage className="space-y-6">
      <MotionSection className="hero-panel p-5">
        <h1 className="text-2xl font-bold text-foreground">Yönetim merkezi</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {data.actorRole === UserRole.UNIT_MANAGER
            ? `${user.fullName} için ${user.managedUnit?.name ?? "departman"} kapsamındaki yönetim alanları`
            : `${user.fullName} için kullanıcı, departman, akış ve mail yönetim alanları`}
        </p>
      </MotionSection>

      <MotionSection className="surface-1 flex flex-wrap gap-2 rounded-[var(--radius-xl)] border p-2">
        {tabs.filter((tab) => allowedTabs.includes(tab.id)).map((tab) => (
          <Link
            key={tab.id}
            href={`/admin?tab=${tab.id}`}
            className={
              activeTab === tab.id
                ? "motion-chip rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-xs)]"
                : "motion-chip rounded-[var(--radius-md)] px-4 py-2 text-sm font-medium text-muted-foreground transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:bg-[hsl(var(--color-primary)/0.12)] hover:text-foreground"
            }
          >
            {tab.label}
          </Link>
        ))}
      </MotionSection>

      {activeTab !== "workflows" ? (
        <MotionSection className="surface-1 rounded-[var(--radius-xl)] border p-5">
          <h2 className="text-lg font-semibold text-foreground">{activeTabMeta.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{activeTabMeta.description}</p>
        </MotionSection>
      ) : null}

      {activeTab === "users" ? (
        <MotionSection>
          <UsersTable
            users={data.users}
            units={data.units.map((unit) => ({
              id: unit.id,
              name: unit.name,
              managerApproverId: unit.managerApproverId ?? null,
              managerApproverName: unit.managerApproverName ?? null,
            }))}
            directorApproverId={data.emailSettings?.directorApproverId ?? null}
            directorApproverName={data.emailSettings?.directorApproverName ?? null}
            totalCount={data.users.length}
            canCreateUsers={canManageUsersTab}
            canEditUsers={canManageUsersTab}
            canToggleUserActive={canManageUsersTab}
            canDeleteUsers={canManageUsersTab}
            canResetPasswords={canManageUsersTab}
          />
        </MotionSection>
      ) : null}

      {activeTab === "units" ? (
        <MotionSection>
          <UnitsTable
            units={data.units}
            users={data.unitOptions}
            canEditUnits={canManageUnitsTab}
            canCreateUnits={data.actorRole === UserRole.ADMIN}
            canDeleteUnits={data.actorRole === UserRole.ADMIN}
            canManageLeadershipAssignments={data.actorRole === UserRole.ADMIN || data.actorRole === UserRole.DIRECTOR}
          />
        </MotionSection>
      ) : null}

      {activeTab === "workflows" && canManageWorkflowsTab ? (
        <MotionSection>
          <WorkflowDefinitionsTable
            definitions={data.workflows}
            groups={data.issueGroups}
            users={data.workflowUsers}
            units={data.workflowUnits}
            requestCategories={data.uiConfig.requestCategories}
            serviceAreas={data.uiConfig.serviceAreas}
          />
        </MotionSection>
      ) : null}

      {activeTab === "operation-types" && canManageOperationTypesTab ? (
        <MotionSection>
          <OperationTypesTable
            operationTypes={data.operationTypes}
            units={data.operationUnits}
            templates={data.operationTemplates}
            isUnitScopedActor={data.actorRole === UserRole.UNIT_MANAGER || data.actorRole === UserRole.MANAGER}
            scopedUnitId={user.managedUnit?.id ?? user.unitId ?? null}
          />
        </MotionSection>
      ) : null}

      {activeTab === "service-targets" && canManageServiceTargetsTab ? (
        <MotionSection>
          <ServiceTargetPoliciesTable
            policies={data.serviceTargetPolicies}
            units={data.operationUnits}
            templates={data.operationTemplates}
            allowGlobalTargets={data.actorRole === UserRole.ADMIN || data.actorRole === UserRole.DIRECTOR}
            isUnitScopedActor={data.actorRole === UserRole.UNIT_MANAGER || data.actorRole === UserRole.MANAGER}
            scopedUnitId={user.managedUnit?.id ?? user.unitId ?? null}
          />
        </MotionSection>
      ) : null}

      {activeTab === "role-permissions" && data.actorRole === UserRole.ADMIN ? (
        <MotionSection>
          <RolePermissionsPanel matrix={data.rolePermissionMatrix} />
        </MotionSection>
      ) : null}

      {activeTab === "bulk-import" && data.actorRole === UserRole.ADMIN ? (
        <MotionSection>
          <BulkImportPanel />
        </MotionSection>
      ) : null}

      {activeTab === "app-settings" && canManageAppSettingsTab && data.emailSettings ? (
        <MotionSection>
          <AppSettingsPanel
            emailSettings={data.emailSettings}
            users={data.appSettingUsers}
            units={data.appSettingUnits}
          />
        </MotionSection>
      ) : null}

      {activeTab === "integrations" && canManageAppSettingsTab && data.arventoSettings ? (
        <MotionSection>
          <IntegrationSettingsPanel arventoSettings={data.arventoSettings} />
        </MotionSection>
      ) : null}
    </MotionPage>
  );
}

async function getActorId() {
  const session = await getAuthSession();
  return session?.user?.id ?? null;
}
