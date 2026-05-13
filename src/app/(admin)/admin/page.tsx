import { redirect } from "next/navigation";
import Link from "next/link";
import { ApprovalRole, UserRole } from "@prisma/client";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { UsersTable } from "@/components/admin/users-table";
import { UnitsTable } from "@/components/admin/units-table";
import { WorkflowDefinitionsTable } from "@/components/admin/workflow-definitions-table";
import { OperationTypesTable } from "@/components/admin/operation-types-table";
import { AppSettingsPanel } from "@/components/admin/app-settings-panel";
import { getReportOptions } from "@/lib/reporting";
import { MotionPage, MotionSection } from "@/components/motion-system";
import { getEmailSettingsView } from "@/lib/app-settings";
import { getUiConfigFromSettings } from "@/lib/ui-config";
import {
  canCreateOrDeleteUsers,
  canEditUsers,
  canManageAppSettings,
  canManageOperationTypes,
  canManageWorkflows,
  canResetPasswords,
  canToggleUserActive,
} from "@/lib/permissions";

async function requireAdminAccess() {
  const session = await getAuthSession();
  if (!session?.user?.id) redirect("/api/auth/signin");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, fullName: true, managedUnit: { select: { id: true, name: true } } },
  });

  if (!user || (user.role !== UserRole.ADMIN && user.role !== UserRole.UNIT_MANAGER)) {
    redirect("/");
  }

  return user;
}

async function getSettingsData(actorRole: UserRole, actorId: string | null, managedUnitId: string | null) {
  const isDepartmentManager = actorRole === UserRole.UNIT_MANAGER;

  const [users, units, groups, definitions, operationTypes, reportOptions, emailSettings] = await Promise.all([
    prisma.user.findMany({
      where:
        isDepartmentManager && managedUnitId
          ? { unitId: managedUnitId }
          : undefined,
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
      where: isDepartmentManager && managedUnitId ? { id: managedUnitId } : undefined,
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
        approvalSteps: {
          orderBy: { sortOrder: "asc" },
        },
      },
      orderBy: [{ groupId: "asc" }, { sortOrder: "asc" }],
    }),
    prisma.operationType.findMany({
          where: isDepartmentManager && managedUnitId ? { unitId: managedUnitId } : undefined,
          include: {
            unit: { select: { name: true } },
            issueTemplate: { select: { title: true } },
          },
          orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
        }),
    getReportOptions({ role: actorRole, actorId: actorId ?? "", managedUnitId }),
    isDepartmentManager ? Promise.resolve(null) : getEmailSettingsView(),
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
      .filter((user) => user.isActive)
      .map((user) => ({
        id: user.id,
        fullName: user.fullName,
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
  };
}

const tabs = [
  { id: "users", label: "Kullanıcılar" },
  { id: "units", label: "Departmanlar" },
  { id: "workflows", label: "Kategoriler ve akışlar" },
  { id: "operation-types", label: "İşlem adımları" },
  { id: "app-settings", label: "Mail ayarları" },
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
  "app-settings": {
    title: "Mail ayarları",
    description: "Bildirim gönderim ayarlarını ve mail şablonlarını yönetin.",
  },
};

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAdminAccess();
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
  const data = await getSettingsData(user.role, actorId, user.managedUnit?.id ?? null);
  const allowedTabs = data.actorRole === UserRole.UNIT_MANAGER ? ["users", "units", "workflows", "operation-types"] : ["users", "units", "workflows", "operation-types", "app-settings"];
  const activeTab: SettingsTab =
    requestedTab === "units" || requestedTab === "workflows" || requestedTab === "operation-types" || requestedTab === "app-settings"
      ? (allowedTabs.includes(requestedTab) ? requestedTab : "users")
      : "users";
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

      <MotionSection className="surface-1 rounded-[var(--radius-xl)] border p-5">
        <h2 className="text-lg font-semibold text-foreground">{activeTabMeta.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{activeTabMeta.description}</p>
      </MotionSection>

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
            canCreateUsers={canCreateOrDeleteUsers(data.actorRole)}
            canEditUsers={canEditUsers(data.actorRole)}
            canToggleUserActive={canToggleUserActive(data.actorRole)}
            canDeleteUsers={canCreateOrDeleteUsers(data.actorRole)}
            canResetPasswords={canResetPasswords(data.actorRole)}
          />
        </MotionSection>
      ) : null}

      {activeTab === "units" ? (
        <MotionSection>
          <UnitsTable units={data.units} users={data.unitOptions} canManageAllUnits={data.actorRole !== UserRole.UNIT_MANAGER} />
        </MotionSection>
      ) : null}

      {activeTab === "workflows" && canManageWorkflows(data.actorRole) ? (
        <MotionSection>
          <WorkflowDefinitionsTable
            definitions={data.workflows}
            groups={data.issueGroups}
            users={data.workflowUsers}
            requestCategories={data.uiConfig.requestCategories}
            serviceAreas={data.uiConfig.serviceAreas}
          />
        </MotionSection>
      ) : null}

      {activeTab === "operation-types" && canManageOperationTypes(data.actorRole) ? (
        <MotionSection>
          <OperationTypesTable operationTypes={data.operationTypes} units={data.operationUnits} templates={data.operationTemplates} />
        </MotionSection>
      ) : null}

      {activeTab === "app-settings" && canManageAppSettings(data.actorRole) && data.emailSettings ? (
        <MotionSection>
          <AppSettingsPanel
            emailSettings={data.emailSettings}
            users={data.appSettingUsers}
            units={data.appSettingUnits}
          />
        </MotionSection>
      ) : null}
    </MotionPage>
  );
}

async function getActorId() {
  const session = await getAuthSession();
  return session?.user?.id ?? null;
}
