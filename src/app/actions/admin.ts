"use server";

import {
  ApprovalRole,
  Prisma,
  EmailAuthMode,
  RequestClass,
  ServiceTargetMetric,
  TicketStatus,
  TicketPriority,
  UserRole,
  WorkflowDefinitionScopeType,
  WorkflowNodeType,
  WorkflowRuleActionType,
  WorkflowRuleStage,
  WorkflowTransitionType,
  WorkflowVersionStatus,
} from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getAuthSession } from "@/lib/auth-options";
import { hashPassword } from "@/lib/password";
import { GLOBAL_APP_SETTINGS_KEY, getGlobalAppSettings } from "@/lib/app-settings";
import { sendEmail } from "@/lib/email";
import { permissionDefinitions, roleHasPermission } from "@/lib/role-permissions";
import {
  normalizeEmail,
  normalizeLookup,
  parseImportBoolean,
  parseImportRole,
  parseUserImportWorkbook,
} from "@/lib/bulk-user-import";
import {
  canCreateOrDeleteUsers,
  canManageAppSettings,
  canManageDepartmentSettings,
} from "@/lib/permissions";

export type AdminActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

export type ImportActionState = AdminActionState & {
  summary?: {
    totalRows: number;
    created: number;
    updated: number;
    skipped: number;
    errors: string[];
  };
};

function isMissingAppSettingsColumnError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("sessionMaxAgeMinutes") ||
    message.includes("sessionUpdateAgeMinutes") ||
    message.includes("session_max_age_minutes") ||
    message.includes("session_update_age_minutes")
  );
}

type ApprovalLineFormValues = {
  unitManagerApproverId: string | null;
  managerApproverId: string | null;
  directorApproverId: string | null;
};

function parseBoolean(value: FormDataEntryValue | null) {
  return value === "true" || value === "on" || value === "1";
}

function parsePositiveInteger(
  value: FormDataEntryValue | null,
  fallback: number,
  min: number,
  max: number
) {
  const parsed = Number.parseInt(typeof value === "string" ? value : "", 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(parsed, min), max);
}

function getApprovalLineFormValues(formData: FormData): ApprovalLineFormValues {
  return {
    unitManagerApproverId: ((formData.get("unitManagerApproverId") as string | null)?.trim() ?? "") || null,
    managerApproverId: ((formData.get("managerApproverId") as string | null)?.trim() ?? "") || null,
    directorApproverId: ((formData.get("directorApproverId") as string | null)?.trim() ?? "") || null,
  };
}

function getTemplateApprovalRoles(formData: FormData): ApprovalRole[] {
  const roleSet = new Set(
    formData
      .getAll("approvalRoles")
      .map((value) => String(value))
      .filter((value): value is ApprovalRole => Object.values(ApprovalRole).includes(value as ApprovalRole))
  );

  return [ApprovalRole.UNIT_MANAGER, ApprovalRole.MANAGER, ApprovalRole.DIRECTOR].filter((role) => roleSet.has(role));
}

function slugifyTemplateTitle(value: string) {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function slugifyGroupKey(value: string) {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseJsonText(value: FormDataEntryValue | null, fieldLabel: string) {
  const raw = (typeof value === "string" ? value : "")?.trim() ?? "";
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as Prisma.InputJsonValue;
  } catch {
    throw new Error(`${fieldLabel} geçerli bir JSON olmalı`);
  }
}

type WorkflowSchemaNodeInput = {
  key: string;
  type: WorkflowNodeType;
  name: string;
  lane?: string | null;
  sortHint: number;
  configJson: Prisma.InputJsonValue | typeof Prisma.JsonNull;
};

type WorkflowSchemaTransitionInput = {
  from: string;
  to: string;
  type: WorkflowTransitionType;
  conditionExpr: string | null;
  priority: number;
};

function parseWorkflowSchema(value: Prisma.InputJsonValue | null) {
  if (!value) {
    return null;
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Workflow şeması bir nesne olmalı");
  }

  const candidate = value as Record<string, unknown>;
  const rawNodes = candidate.nodes;
  const rawTransitions = candidate.transitions;

  if (!Array.isArray(rawNodes) || !Array.isArray(rawTransitions)) {
    throw new Error("Workflow şeması nodes ve transitions dizileri içermeli");
  }

  const nodeKeySet = new Set<string>();
  const nodes: WorkflowSchemaNodeInput[] = rawNodes.map((rawNode, index) => {
    if (!rawNode || typeof rawNode !== "object" || Array.isArray(rawNode)) {
      throw new Error(`Workflow node #${index + 1} geçersiz`);
    }

    const node = rawNode as Record<string, unknown>;
    const key = typeof node.key === "string" ? node.key.trim() : "";
    const type = typeof node.type === "string" ? node.type.trim() : "";
    const name = typeof node.name === "string" && node.name.trim() ? node.name.trim() : key;
    const lane = typeof node.lane === "string" && node.lane.trim() ? node.lane.trim() : null;
    const sortHint = typeof node.sortHint === "number" && Number.isFinite(node.sortHint) ? node.sortHint : index;

    if (!key) {
      throw new Error(`Workflow node #${index + 1} için key zorunlu`);
    }
    if (!Object.values(WorkflowNodeType).includes(type as WorkflowNodeType)) {
      throw new Error(`Workflow node ${key} için geçersiz type`);
    }
    if (nodeKeySet.has(key)) {
      throw new Error(`Workflow node key tekrarlı: ${key}`);
    }
    nodeKeySet.add(key);

    const configSource = node.config ?? node.configJson ?? null;

    return {
      key,
      type: type as WorkflowNodeType,
      name,
      lane,
      sortHint,
      configJson:
        configSource === null || typeof configSource === "undefined"
          ? Prisma.JsonNull
          : (configSource as Prisma.InputJsonValue),
    };
  });

  if (!nodes.some((node) => node.type === WorkflowNodeType.START)) {
    throw new Error("Workflow şemasında en az bir START node olmalı");
  }

  const transitions: WorkflowSchemaTransitionInput[] = rawTransitions.map((rawTransition, index) => {
    if (!rawTransition || typeof rawTransition !== "object" || Array.isArray(rawTransition)) {
      throw new Error(`Workflow transition #${index + 1} geçersiz`);
    }

    const transition = rawTransition as Record<string, unknown>;
    const from = typeof transition.from === "string" ? transition.from.trim() : "";
    const to = typeof transition.to === "string" ? transition.to.trim() : "";
    const type =
      typeof transition.type === "string" && transition.type.trim()
        ? transition.type.trim()
        : WorkflowTransitionType.DEFAULT;
    const conditionExpr =
      typeof transition.conditionExpr === "string" && transition.conditionExpr.trim()
        ? transition.conditionExpr.trim()
        : null;
    const priority =
      typeof transition.priority === "number" && Number.isFinite(transition.priority) ? transition.priority : index;

    if (!from || !to) {
      throw new Error(`Workflow transition #${index + 1} için from ve to zorunlu`);
    }
    if (!nodeKeySet.has(from) || !nodeKeySet.has(to)) {
      throw new Error(`Workflow transition ${from} -> ${to} tanımsız node içeriyor`);
    }
    if (!Object.values(WorkflowTransitionType).includes(type as WorkflowTransitionType)) {
      throw new Error(`Workflow transition ${from} -> ${to} için geçersiz type`);
    }

    return {
      from,
      to,
      type: type as WorkflowTransitionType,
      conditionExpr,
      priority,
    };
  });

  return { nodes, transitions };
}

function revalidateWorkflowPaths() {
  revalidatePath("/admin/workflows");
  revalidatePath("/admin");
  revalidatePath("/request");
}

function buildTemplateWorkflowCode(title: string, templateId: number) {
  const base = slugifyTemplateTitle(title) || "workflow";
  return `${base}-wf-${templateId}`;
}

function buildWorkflowRuleKey(name: string) {
  const base = slugifyTemplateTitle(name) || "rule";
  return `${base}-${Date.now().toString().slice(-6)}`;
}

function buildWorkflowPresetKey(name: string) {
  const base = slugifyTemplateTitle(name) || "preset";
  return `${base}-${Date.now().toString().slice(-6)}`;
}

async function syncUserApprovalLines(params: {
  tx: Prisma.TransactionClient;
  userId: string;
  values: ApprovalLineFormValues;
}) {
  const entries: Array<{ role: ApprovalRole; approverId: string | null }> = [
    { role: ApprovalRole.UNIT_MANAGER, approverId: params.values.unitManagerApproverId },
    { role: ApprovalRole.MANAGER, approverId: params.values.managerApproverId },
    { role: ApprovalRole.DIRECTOR, approverId: params.values.directorApproverId },
  ];

  for (const entry of entries) {
    if (entry.approverId && entry.approverId === params.userId) {
      throw new Error("Kullanıcı kendini onay hattına ekleyemez");
    }
  }

  const approverIds = entries.map((entry) => entry.approverId).filter((value): value is string => Boolean(value));
  if (approverIds.length > 0) {
    const approvers = await params.tx.user.findMany({
      where: { id: { in: approverIds }, isActive: true },
      select: { id: true },
    });

    if (approvers.length !== new Set(approverIds).size) {
      throw new Error("Seçilen onay hattı kullanıcılarından biri bulunamadı");
    }
  }

  await params.tx.userApprovalLine.deleteMany({
    where: { userId: params.userId },
  });

  const createData = entries
    .filter((entry): entry is { role: ApprovalRole; approverId: string } => Boolean(entry.approverId))
    .map((entry, index) => ({
      userId: params.userId,
      approverId: entry.approverId,
      role: entry.role,
      sortOrder: index + 1,
    }));

  if (createData.length > 0) {
    await params.tx.userApprovalLine.createMany({
      data: createData,
    });
  }
}

async function getSettingsActor() {
  const session = await getAuthSession();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }
  
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, unitId: true, managedUnit: { select: { id: true } } },
  });
  
  if (!user || (user.role !== UserRole.ADMIN && user.role !== UserRole.DIRECTOR && user.role !== UserRole.UNIT_MANAGER && user.role !== UserRole.MANAGER)) {
    throw new Error("Settings access required");
  }
  
  return {
    id: user.id,
    role: user.role,
    managedUnitId: user.managedUnit?.id ?? user.unitId ?? null,
  };
}

async function requireGlobalSettingsAccess() {
  const actor = await getSettingsActor();
  if (!canManageAppSettings(actor.role)) {
    throw new Error("Global settings access required");
  }
  return actor;
}

async function requireDepartmentSettingsAccess() {
  const actor = await getSettingsActor();
  if (!canManageDepartmentSettings(actor.role)) {
    throw new Error("Department settings access required");
  }
  return actor;
}

async function requireServiceTargetAccess() {
  const actor = await getSettingsActor();
  if (!(await roleHasPermission(actor.role, "service-targets.manage"))) {
    throw new Error("Service target access required");
  }
  return actor;
}

async function requireUnitManagementAccess() {
  const actor = await getSettingsActor();
  if (!(await roleHasPermission(actor.role, "units.manage"))) {
    throw new Error("Unit management access required");
  }
  return actor;
}

async function requireImportAccess() {
  const actor = await getSettingsActor();
  if (actor.role !== UserRole.ADMIN) {
    throw new Error("Import access required");
  }
  return actor;
}

function isUnitScopedServiceTargetActor(role: UserRole) {
  return role === UserRole.UNIT_MANAGER || role === UserRole.MANAGER;
}

// Get all users with their units
export async function getAdminUsers() {
  const actor = await getSettingsActor();
  const [users, settings] = await Promise.all([
    prisma.user.findMany({
      where:
        actor.role === UserRole.UNIT_MANAGER && actor.managedUnitId
          ? { unitId: actor.managedUnitId }
          : undefined,
      include: {
        unit: {
          select: {
            id: true,
            name: true,
            managerId: true,
            manager: {
              select: {
                fullName: true,
              },
            },
            managerApproverId: true,
            managerApprover: {
              select: {
                fullName: true,
              },
            },
          },
        },
        supervisor: {
          select: {
            fullName: true,
          },
        },
        managedUnit: {
          select: {
            id: true,
            name: true,
          },
        },
        approvalLines: {
          include: {
            approver: {
              select: {
                fullName: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    getGlobalAppSettings(),
  ]);
  
  return users.map(u => ({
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
    unitManagerApproverName: u.unit?.manager.fullName ?? null,
    managerApproverId: u.unit?.managerApproverId ?? null,
    managerApproverName: u.unit?.managerApprover?.fullName ?? null,
    directorApproverId: settings?.directorApproverId ?? null,
    directorApproverName: settings?.directorApprover?.fullName ?? null,
    createdAt: u.createdAt.toISOString(),
  }));
}

export async function setUserPassword(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    const userId = formData.get("userId") as string;
    const password = (formData.get("password") as string | null)?.trim() ?? "";

    if (!userId || password.length < 4) {
      return { status: "error", message: "Şifre en az 4 karakter olmalı" };
    }

    if (actor.role === UserRole.UNIT_MANAGER) {
      if (!actor.managedUnitId) {
        return { status: "error", message: "Yönetici departmanı bulunamadı" };
      }

      const targetUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { unitId: true },
      });

      if (!targetUser || targetUser.unitId !== actor.managedUnitId) {
        return { status: "error", message: "Sadece kendi departmanınızdaki kullanıcıların şifresini sıfırlayabilirsiniz" };
      }
    }

    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: hashPassword(password) },
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin");

    return { status: "success", message: "Şifre güncellendi" };
  } catch {
    return { status: "error", message: "İşlem başarısız" };
  }
}

export async function createUser(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    if (!canCreateOrDeleteUsers(actor.role)) {
      return { status: "error", message: "Kullanıcı oluşturma yetkiniz yok" };
    }

    const fullName = (formData.get("fullName") as string | null)?.trim() ?? "";
    const email = (formData.get("email") as string | null)?.trim().toLowerCase() ?? "";
    const windowsUsernameRaw = (formData.get("windowsUsername") as string | null)?.trim() ?? "";
    const password = (formData.get("password") as string | null)?.trim() ?? "";
    const role = (formData.get("role") as UserRole | null) ?? UserRole.USER;
    const unitId = ((formData.get("unitId") as string | null)?.trim() || null);
    const supervisorId = ((formData.get("supervisorId") as string | null)?.trim() || null);
    const approvalLineValues = getApprovalLineFormValues(formData);

    if (!fullName || !email || password.length < 4) {
      return { status: "error", message: "Ad soyad, e-posta ve en az 4 karakterli şifre zorunlu" };
    }

    if (!Object.values(UserRole).includes(role)) {
      return { status: "error", message: "Geçersiz rol" };
    }

    if (supervisorId && supervisorId === unitId) {
      return { status: "error", message: "Üst yönetici seçimi geçersiz" };
    }

    if (supervisorId) {
      const supervisorExists = await prisma.user.findUnique({
        where: { id: supervisorId },
        select: { id: true, isActive: true },
      });

      if (!supervisorExists) {
        return { status: "error", message: "Seçilen üst yönetici bulunamadı" };
      }
    }

    if (unitId) {
      const unitExists = await prisma.unit.findUnique({
        where: { id: unitId },
        select: { id: true },
      });

      if (!unitExists) {
        return { status: "error", message: "Seçilen departman bulunamadı" };
      }
    }

    const createdUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName,
          email,
          windowsUsername: windowsUsernameRaw || null,
          passwordHash: hashPassword(password),
          role,
          unitId,
          supervisorId,
          isActive: true,
        },
      });

      await syncUserApprovalLines({
        tx,
        userId: user.id,
        values: approvalLineValues,
      });

      return user;
    });

    if (!supervisorId && approvalLineValues.unitManagerApproverId) {
      await prisma.user.update({
        where: { id: createdUser.id },
        data: {
          supervisorId: approvalLineValues.unitManagerApproverId,
        },
      });
    }

    revalidatePath("/admin/users");
    revalidatePath("/admin");
    revalidatePath("/");

    return { status: "success", message: "Kullanıcı oluşturuldu" };
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.includes("Unique constraint")) {
        if (error.message.includes("email")) {
          return { status: "error", message: "Bu e-posta adresi zaten kayıtlı" };
        }

        if (error.message.includes("windowsUsername")) {
          return { status: "error", message: "Bu kullanıcı adı zaten kayıtlı" };
        }

        return { status: "error", message: "Aynı bilgilerle kayıtlı bir kullanıcı zaten var" };
      }
    }

    console.error("Create user failed", error);
    return { status: "error", message: "Kullanıcı oluşturulamadı" };
  }
}

export async function updateUserProfile(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    if (!canCreateOrDeleteUsers(actor.role)) {
      return { status: "error", message: "Kullanıcı güncelleme yetkiniz yok" };
    }

    const userId = (formData.get("userId") as string | null)?.trim() ?? "";
    const fullName = (formData.get("fullName") as string | null)?.trim() ?? "";
    const email = (formData.get("email") as string | null)?.trim().toLowerCase() ?? "";
    const windowsUsernameRaw = (formData.get("windowsUsername") as string | null)?.trim() ?? "";
    const role = (formData.get("role") as UserRole | null) ?? UserRole.USER;
    const unitId = ((formData.get("unitId") as string | null)?.trim() || null);
    const supervisorId = ((formData.get("supervisorId") as string | null)?.trim() || null);
    const approvalLineValues = getApprovalLineFormValues(formData);

    if (!userId || !fullName || !email) {
      return { status: "error", message: "Ad soyad ve e-posta zorunlu" };
    }

    if (!Object.values(UserRole).includes(role)) {
      return { status: "error", message: "Geçersiz rol" };
    }

    if (supervisorId && supervisorId === userId) {
      return { status: "error", message: "Kullanıcı kendine bağlanamaz" };
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          fullName,
          email,
          windowsUsername: windowsUsernameRaw || null,
          role,
          unitId,
          supervisorId: supervisorId || approvalLineValues.unitManagerApproverId,
        },
      });

      await syncUserApprovalLines({
        tx,
        userId,
        values: approvalLineValues,
      });
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin");
    revalidatePath("/");

    return { status: "success", message: "Kullanıcı güncellendi" };
  } catch {
    return { status: "error", message: "Kullanıcı güncellenemedi" };
  }
}

export async function deleteUser(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    if (!canCreateOrDeleteUsers(actor.role)) {
      return { status: "error", message: "Kullanıcı silme yetkiniz yok" };
    }

    const userId = (formData.get("userId") as string | null)?.trim() ?? "";
    if (!userId) {
      return { status: "error", message: "Kullanıcı seçilmedi" };
    }

    if (userId === actor.id) {
      return { status: "error", message: "Kendi hesabınızı silemezsiniz" };
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        managedUnit: { select: { id: true } },
        _count: {
          select: {
            directReports: true,
            devices: true,
            requestedTickets: true,
            assignedTickets: true,
            targetTickets: true,
            approvedTickets: true,
            approvalsAssigned: true,
            comments: true,
            ticketEvents: true,
          },
        },
      },
    });

    if (!user) {
      return { status: "error", message: "Kullanıcı bulunamadı" };
    }

    const hasDependencies =
      Boolean(user.managedUnit) ||
      user._count.directReports > 0 ||
      user._count.devices > 0 ||
      user._count.requestedTickets > 0 ||
      user._count.assignedTickets > 0 ||
      user._count.targetTickets > 0 ||
      user._count.approvedTickets > 0 ||
      user._count.approvalsAssigned > 0 ||
      user._count.comments > 0;

    if (hasDependencies) {
      const hasTransferableAssignments =
      user._count.assignedTickets > 0 ||
      user._count.targetTickets > 0 ||
      user._count.approvedTickets > 0 ||
      user._count.requestedTickets > 0 ||
      user._count.devices > 0 ||
      user._count.comments > 0;

      if (hasTransferableAssignments) {
        return { status: "error", message: "Bu kullanıcı üzerinde aktif kayıtlar var. Önce kayıt devri yapın veya hesabı pasife alın." };
      }

      if (Boolean(user.managedUnit) || user._count.directReports > 0) {
        return { status: "error", message: "Bu kullanıcı yönetim yapısına bağlı. Önce bağlı kullanıcı ve departman ilişkilerini düzenleyin." };
      }

      return { status: "error", message: "Bu kullanıcı geçmiş kayıtlara bağlı. Silmek yerine pasife alın." };
    }

    await prisma.user.delete({
      where: { id: userId },
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin");
    revalidatePath("/");

    return { status: "success", message: "Kullanıcı silindi" };
  } catch {
    return { status: "error", message: "Kullanıcı silinemedi" };
  }
}

export async function transferUserAssignments(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    if (!canCreateOrDeleteUsers(actor.role)) {
      return { status: "error", message: "Kayıt devri yetkiniz yok" };
    }

    const sourceUserId = (formData.get("sourceUserId") as string | null)?.trim() ?? "";
    const targetUserId = (formData.get("targetUserId") as string | null)?.trim() ?? "";

    if (!sourceUserId || !targetUserId) {
      return { status: "error", message: "Kaynak ve hedef kullanıcı seçilmelidir" };
    }

    if (sourceUserId === targetUserId) {
      return { status: "error", message: "Kayıtlar aynı kullanıcıya devredilemez" };
    }

    const [sourceUser, targetUser] = await Promise.all([
      prisma.user.findUnique({
        where: { id: sourceUserId },
        select: { id: true, fullName: true, unitId: true },
      }),
      prisma.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, fullName: true, unitId: true, isActive: true },
      }),
    ]);

    if (!sourceUser || !targetUser || !targetUser.isActive) {
      return { status: "error", message: "Seçilen kullanıcı bilgileri doğrulanamadı" };
    }

    const [
      requestedTickets,
      assignedTickets,
      targetTickets,
      approvedTickets,
      ownedDevices,
      comments,
      openProcessSteps,
      openTasks,
    ] = await prisma.$transaction([
      prisma.ticket.updateMany({
        where: { requesterId: sourceUserId },
        data: { requesterId: targetUserId },
      }),
      prisma.ticket.updateMany({
        where: { assigneeId: sourceUserId },
        data: { assigneeId: targetUserId },
      }),
      prisma.ticket.updateMany({
        where: { targetAssigneeId: sourceUserId },
        data: { targetAssigneeId: targetUserId },
      }),
      prisma.ticket.updateMany({
        where: { approvedById: sourceUserId },
        data: { approvedById: targetUserId },
      }),
      prisma.device.updateMany({
        where: { ownerId: sourceUserId },
        data: { ownerId: targetUserId },
      }),
      prisma.ticketComment.updateMany({
        where: { authorId: sourceUserId },
        data: { authorId: targetUserId },
      }),
      prisma.ticketProcessStep.updateMany({
        where: {
          assigneeId: sourceUserId,
          status: { in: ["PENDING", "ACTIVE"] },
        },
        data: { assigneeId: targetUserId },
      }),
      prisma.ticketTask.updateMany({
        where: {
          assigneeId: sourceUserId,
          status: "OPEN",
        },
        data: { assigneeId: targetUserId },
      }),
    ]);

    revalidatePath("/admin/users");
    revalidatePath("/admin");
    revalidatePath("/incoming-tickets");
    revalidatePath("/tickets");
    revalidatePath("/");

    const totalTransferred =
      requestedTickets.count +
      assignedTickets.count +
      targetTickets.count +
      approvedTickets.count +
      ownedDevices.count +
      comments.count +
      openProcessSteps.count +
      openTasks.count;

    if (totalTransferred === 0) {
      return { status: "success", message: "Devredilecek aktif kayıt bulunamadı" };
    }

    return {
      status: "success",
      message: `${sourceUser.fullName} üzerindeki ${totalTransferred} kayıt ilişkisi ${targetUser.fullName} kullanıcısına aktarıldı`,
    };
  } catch {
    return { status: "error", message: "Kayıt devri tamamlanamadı" };
  }
}

// Update user role
export async function updateUserRole(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    if (!canCreateOrDeleteUsers(actor.role)) {
      return { status: "error", message: "Rol değiştirme yetkiniz yok" };
    }
    
    const userId = formData.get("userId") as string;
    const role = formData.get("role") as UserRole;
    
    if (!userId || !role) {
      return { status: "error", message: "Eksik bilgi" };
    }
    
    if (!Object.values(UserRole).includes(role)) {
      return { status: "error", message: "Geçersiz rol" };
    }
    
    await prisma.user.update({
      where: { id: userId },
      data: { role },
    });
    
    revalidatePath("/admin/users");
    revalidatePath("/admin");
    revalidatePath("/");
    
    return { status: "success", message: "Rol güncellendi" };
  } catch {
    return { status: "error", message: "İşlem başarısız" };
  }
}

// Update user unit
export async function updateUserUnit(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    if (!canCreateOrDeleteUsers(actor.role)) {
      return { status: "error", message: "Departman atama yetkiniz yok" };
    }
    
    const userId = formData.get("userId") as string;
    const unitId = formData.get("unitId") as string | null;
    
    if (!userId) {
      return { status: "error", message: "Kullanıcı seçilmedi" };
    }
    await prisma.user.update({
      where: { id: userId },
      data: { unitId: unitId || undefined },
    });
    
    revalidatePath("/admin/users");
    revalidatePath("/admin");
    revalidatePath("/");
    
    return { status: "success", message: "Departman ataması güncellendi" };
  } catch {
    return { status: "error", message: "İşlem başarısız" };
  }
}

export async function updateUserSupervisor(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    if (!canCreateOrDeleteUsers(actor.role)) {
      return { status: "error", message: "Üst yönetici güncelleme yetkiniz yok" };
    }

    const userId = formData.get("userId") as string;
    const supervisorId = (formData.get("supervisorId") as string) || null;

    if (!userId) {
      return { status: "error", message: "Kullanıcı seçilmedi" };
    }

    if (userId === supervisorId) {
      return { status: "error", message: "Kullanıcı kendine bağlanamaz" };
    }

    await prisma.user.update({
      where: { id: userId },
      data: { supervisorId: supervisorId || null },
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin");
    revalidatePath("/");

    return { status: "success", message: "Bağlılık güncellendi" };
  } catch {
    return { status: "error", message: "İşlem başarısız" };
  }
}

export async function updateDirectorApprover(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireGlobalSettingsAccess();

    const directorApproverId = ((formData.get("directorApproverId") as string | null)?.trim() ?? "") || null;

    if (directorApproverId) {
      const director = await prisma.user.findUnique({
        where: { id: directorApproverId, isActive: true },
        select: { id: true },
      });

      if (!director) {
        return { status: "error", message: "Seçilen direktör bulunamadı" };
      }
    }

    await prisma.appSettings.upsert({
      where: { key: GLOBAL_APP_SETTINGS_KEY },
      create: {
        key: GLOBAL_APP_SETTINGS_KEY,
        directorApproverId,
      },
      update: {
        directorApproverId,
      },
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin");
    return { status: "success", message: "Direktör ataması güncellendi" };
  } catch {
    return { status: "error", message: "Direktör ataması güncellenemedi" };
  }
}

export async function updateUnitManagerApprover(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    const unitId = (formData.get("unitId") as string | null)?.trim() ?? "";
    const managerApproverId = ((formData.get("managerApproverId") as string | null)?.trim() ?? "") || null;

    if (!unitId) {
      return { status: "error", message: "Departman seçilmedi" };
    }

    if (actor.role === UserRole.UNIT_MANAGER && actor.managedUnitId !== unitId) {
      return { status: "error", message: "Sadece kendi departmanınız için müdür atayabilirsiniz" };
    }

    const unit = await prisma.unit.findUnique({
      where: { id: unitId },
      select: { id: true, managerId: true },
    });

    if (!unit) {
      return { status: "error", message: "Departman bulunamadı" };
    }

    if (managerApproverId === unit.managerId) {
      return { status: "error", message: "Departman yöneticisi ile müdür aynı kişi olamaz" };
    }

    if (managerApproverId) {
      const managerApprover = await prisma.user.findUnique({
        where: { id: managerApproverId, isActive: true },
        select: { id: true },
      });

      if (!managerApprover) {
        return { status: "error", message: "Seçilen müdür bulunamadı" };
      }
    }

    await prisma.unit.update({
      where: { id: unitId },
      data: {
        managerApproverId,
      },
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin/units");
    revalidatePath("/admin");
    return { status: "success", message: "Departman müdürü güncellendi" };
  } catch {
    return { status: "error", message: "Departman müdürü güncellenemedi" };
  }
}

// Toggle user active status
export async function toggleUserActive(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    if (!canCreateOrDeleteUsers(actor.role)) {
      return { status: "error", message: "Kullanıcı durumu güncelleme yetkiniz yok" };
    }
    
    const userId = formData.get("userId") as string;
    const isActive = formData.get("isActive") === "true";
    
    if (!userId) {
      return { status: "error", message: "Kullanıcı seçilmedi" };
    }
    
    await prisma.user.update({
      where: { id: userId },
      data: { isActive },
    });
    
    revalidatePath("/admin/users");
    revalidatePath("/admin");
    
    return { status: "success", message: isActive ? "Kullanıcı aktif" : "Kullanıcı pasif" };
  } catch {
    return { status: "error", message: "İşlem başarısız" };
  }
}

// Get all departments with managers
export async function getAdminUnits() {
  const actor = await getSettingsActor();
  
  const units = await prisma.unit.findMany({
    where:
      actor.role === UserRole.UNIT_MANAGER && actor.managedUnitId
        ? { id: actor.managedUnitId }
        : undefined,
    include: {
      manager: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
      managerApprover: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
      _count: {
        select: { members: true },
      },
    },
    orderBy: { name: "asc" },
  });
  
  return units.map(u => ({
    id: u.id,
    name: u.name,
    description: u.description,
    managerId: u.managerId,
    managerName: u.manager?.fullName || null,
    managerApproverId: u.managerApproverId,
    managerApproverName: u.managerApprover?.fullName || null,
    memberCount: u._count.members,
  }));
}

// Create new department
export async function createUnit(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireGlobalSettingsAccess();
    
    const name = (formData.get("name") as string)?.trim();
    const description = (formData.get("description") as string)?.trim() || null;
    const managerId = ((formData.get("managerId") as string | null)?.trim() ?? "") || null;
    const managerApproverId = ((formData.get("managerApproverId") as string | null)?.trim() ?? "") || null;
    
    if (!name) {
      return { status: "error", message: "Departman adı zorunlu" };
    }

    if (!managerId) {
      return { status: "error", message: "Departman yöneticisi seçmek zorunlu" };
    }

    if (managerApproverId === managerId) {
      return { status: "error", message: "Departman yöneticisi ile müdür aynı kişi olamaz" };
    }

    const manager = await prisma.user.findUnique({
      where: { id: managerId },
      select: { id: true, managedUnit: { select: { id: true, name: true } } },
    });

    if (!manager) {
      return { status: "error", message: "Seçilen yönetici bulunamadı" };
    }

    if (managerApproverId) {
      const managerApprover = await prisma.user.findUnique({
        where: { id: managerApproverId },
        select: { id: true },
      });

      if (!managerApprover) {
        return { status: "error", message: "Seçilen müdür bulunamadı" };
      }
    }

    if (manager.managedUnit) {
      return { status: "error", message: `${manager.managedUnit.name} için atanmış bir yönetici seçildi` };
    }
    
    await prisma.unit.create({
      data: {
        name,
        description,
        managerId,
        managerApproverId,
      },
    });
    
    // If manager assigned, update their role to UNIT_MANAGER
    if (managerId) {
      await prisma.user.update({
        where: { id: managerId },
        data: { role: UserRole.UNIT_MANAGER },
      });
    }
    
    revalidatePath("/admin/units");
    revalidatePath("/admin/users");
    revalidatePath("/admin");
    
    return { status: "success", message: "Departman oluşturuldu" };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { status: "error", message: "Seçilen yönetici zaten başka bir departmana atanmış" };
    }
    console.error("Create unit failed", error);
    return { status: "error", message: "Departman oluşturulamadı" };
  }
}

// Update department
export async function updateUnit(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireUnitManagementAccess();
    
    const unitId = formData.get("unitId") as string;
    const name = (formData.get("name") as string)?.trim();
    const description = (formData.get("description") as string)?.trim() || null;
    const submittedManagerId = ((formData.get("managerId") as string | null)?.trim() ?? "") || null;
    const submittedManagerApproverId = ((formData.get("managerApproverId") as string | null)?.trim() ?? "") || null;
    
    if (!unitId || !name) {
      return { status: "error", message: "Eksik bilgi" };
    }

    if (actor.role === UserRole.UNIT_MANAGER) {
      if (!actor.managedUnitId) {
        return { status: "error", message: "Yönetici departmanı bulunamadı" };
      }

      if (unitId !== actor.managedUnitId) {
        return { status: "error", message: "Sadece kendi departmanını güncelleyebilirsiniz" };
      }
    }

    if (actor.role === UserRole.MANAGER) {
      if (!actor.managedUnitId) {
        return { status: "error", message: "Yetki kapsamı için departman bulunamadı" };
      }

      if (unitId !== actor.managedUnitId) {
        return { status: "error", message: "Sadece kendi departmanınızı güncelleyebilirsiniz" };
      }
    }

    const existingUnit = await prisma.unit.findUnique({
      where: { id: unitId },
      select: { id: true, managerId: true, managerApproverId: true },
    });

    if (!existingUnit) {
      return { status: "error", message: "Departman bulunamadı" };
    }

    const canManageAssignments = actor.role === UserRole.ADMIN || actor.role === UserRole.DIRECTOR;
    const managerId = canManageAssignments ? submittedManagerId : existingUnit.managerId;
    const managerApproverId = canManageAssignments ? submittedManagerApproverId : existingUnit.managerApproverId;

    if (!managerId) {
      return { status: "error", message: "Departman yöneticisi seçmek zorunlu" };
    }

    if (managerApproverId === managerId) {
      return { status: "error", message: "Departman yöneticisi ile müdür aynı kişi olamaz" };
    }

    const manager = await prisma.user.findUnique({
      where: { id: managerId },
      select: { id: true, managedUnit: { select: { id: true, name: true } } },
    });

    if (!manager) {
      return { status: "error", message: "Seçilen yönetici bulunamadı" };
    }

    if (managerApproverId) {
      const managerApprover = await prisma.user.findUnique({
        where: { id: managerApproverId },
        select: { id: true },
      });

      if (!managerApprover) {
        return { status: "error", message: "Seçilen müdür bulunamadı" };
      }
    }

    if (manager.managedUnit && manager.managedUnit.id !== unitId) {
      return { status: "error", message: `${manager.managedUnit.name} için atanmış bir yönetici seçildi` };
    }
    
    await prisma.unit.update({
      where: { id: unitId },
      data: {
        name,
        description,
        ...(canManageAssignments
          ? {
              managerId,
              managerApproverId,
            }
          : {}),
      },
    });
    
    if (canManageAssignments && managerId) {
      await prisma.user.update({
        where: { id: managerId },
        data: { role: UserRole.UNIT_MANAGER },
      });
    }
    
    revalidatePath("/admin/units");
    revalidatePath("/admin/users");
    revalidatePath("/admin");
    
    return { status: "success", message: "Departman güncellendi" };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { status: "error", message: "Seçilen yönetici zaten başka bir departmana atanmış" };
    }
    console.error("Update unit failed", error);
    if (error instanceof Error && error.message) {
      return { status: "error", message: `Güncelleme başarısız: ${error.message.slice(0, 220)}` };
    }
    return { status: "error", message: "Güncelleme başarısız" };
  }
}

// Delete department
export async function deleteUnit(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireGlobalSettingsAccess();
    
    const unitId = formData.get("unitId") as string;
    
    if (!unitId) {
      return { status: "error", message: "Departman seçilmedi" };
    }

    const usage = await prisma.unit.findUnique({
      where: { id: unitId },
      select: {
        _count: {
          select: {
            members: true,
            targetTickets: true,
            operationTypes: true,
          },
        },
      },
    });

    if (!usage) {
      return { status: "error", message: "Departman bulunamadı" };
    }

    if (usage._count.targetTickets > 0 || usage._count.operationTypes > 0) {
      return { status: "error", message: "Bu departman aktif kayıtlarda veya işlem tiplerinde kullanılıyor. Önce bağlı kayıtları temizleyin." };
    }

    // Remove users from this unit first
    await prisma.user.updateMany({
      where: { unitId },
      data: { unitId: null },
    });
    
    await prisma.unit.delete({
      where: { id: unitId },
    });
    
    revalidatePath("/admin/units");
    revalidatePath("/admin/users");
    revalidatePath("/admin");
    
    return { status: "success", message: "Departman silindi" };
  } catch {
    return { status: "error", message: "Silme başarısız" };
  }
}

export async function updateIssueTemplateWorkflow(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const templateId = Number(formData.get("templateId"));
    const requestClass = formData.get("requestClass") as RequestClass;
    const requiresApproval = formData.get("requiresApproval") === "true";
    const approvalLevels = Number(formData.get("approvalLevels") || 0);
    const defaultAssigneeId = ((formData.get("defaultAssigneeId") as string | null)?.trim() ?? "") || null;
    const defaultUnitId = ((formData.get("defaultUnitId") as string | null)?.trim() ?? "") || null;
    const approvalRoles = getTemplateApprovalRoles(formData);

    if (!templateId || !Object.values(RequestClass).includes(requestClass)) {
      return { status: "error", message: "Geçersiz kayıt tanımı" };
    }

    if (defaultAssigneeId) {
      const user = await prisma.user.findUnique({
        where: { id: defaultAssigneeId },
        select: { id: true, role: true, isActive: true },
      });
      if (!user || !user.isActive || user.role === UserRole.ADMIN) {
        return { status: "error", message: "Varsayılan atanan olarak aktif bir operasyon kullanıcısı seçin" };
      }
    }

    if (defaultUnitId) {
      const unit = await prisma.unit.findUnique({
        where: { id: defaultUnitId },
        select: { id: true },
      });
      if (!unit) {
        return { status: "error", message: "Varsayılan birim bulunamadı" };
      }
    }

      await prisma.$transaction(async (tx) => {
        await tx.issueTemplate.update({
          where: { id: templateId },
          data: {
            requestClass,
            requiresApproval,
            approvalLevels: requiresApproval
              ? Math.max(approvalRoles.length || 1, approvalLevels)
              : 0,
            defaultAssigneeId: defaultAssigneeId || null,
            defaultUnitId: defaultUnitId || null,
          },
        });

        await tx.issueTemplateApprovalStep.deleteMany({
          where: { templateId },
        });

        if (requiresApproval && approvalRoles.length > 0) {
          await tx.issueTemplateApprovalStep.createMany({
            data: approvalRoles.map((role, index) => ({
              templateId,
              role,
              sortOrder: index + 1,
            })),
          });
        }
      });

      revalidatePath("/admin/workflows");
    revalidatePath("/admin");
    revalidatePath("/");

    return { status: "success", message: "Akış tanımı güncellendi" };
  } catch {
    return { status: "error", message: "Akış tanımı güncellenemedi" };
  }
}

export async function createIssueTemplateDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const title = (formData.get("title") as string | null)?.trim() ?? "";
    const description = ((formData.get("description") as string | null)?.trim() ?? "") || null;
    const requestCategoryKey = ((formData.get("requestCategoryKey") as string | null)?.trim() ?? "") || null;
    const serviceAreaKey = ((formData.get("serviceAreaKey") as string | null)?.trim() ?? "") || null;
    const groupId = Number(formData.get("groupId"));
    const requestClass = formData.get("requestClass") as RequestClass;
    const requiresApproval = formData.get("requiresApproval") === "true";
    const defaultAssigneeId = ((formData.get("defaultAssigneeId") as string | null)?.trim() ?? "") || null;
    const defaultUnitId = ((formData.get("defaultUnitId") as string | null)?.trim() ?? "") || null;
    const approvalRoles = getTemplateApprovalRoles(formData);
    const sortOrderInput = Number(formData.get("sortOrder") || 0);

    if (!title || !groupId || !Object.values(RequestClass).includes(requestClass)) {
      return { status: "error", message: "Kategori adı, grup ve sınıf zorunlu" };
    }

    const group = await prisma.issueGroup.findUnique({
      where: { id: groupId },
      select: { id: true },
    });

    if (!group) {
      return { status: "error", message: "Seçilen grup bulunamadı" };
    }

    if (defaultAssigneeId) {
      const user = await prisma.user.findUnique({
        where: { id: defaultAssigneeId },
        select: { id: true, role: true, isActive: true },
      });
      if (!user || !user.isActive || user.role === UserRole.ADMIN) {
        return { status: "error", message: "Varsayılan atanan olarak aktif bir operasyon kullanıcısı seçin" };
      }
    }

    if (defaultUnitId) {
      const unit = await prisma.unit.findUnique({
        where: { id: defaultUnitId },
        select: { id: true },
      });
      if (!unit) {
        return { status: "error", message: "Varsayılan birim bulunamadı" };
      }
    }

    const lastTemplate = await prisma.issueTemplate.findFirst({
      where: { groupId },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });

    const baseSlug = slugifyTemplateTitle(title);
    const slug = `${baseSlug || "kategori"}-${Date.now().toString().slice(-6)}`;

    await prisma.$transaction(async (tx) => {
      const template = await tx.issueTemplate.create({
        data: {
          title,
          description,
          requestCategoryKey,
          serviceAreaKey,
          groupId,
          slug,
            requestClass,
            requiresApproval,
            approvalLevels: requiresApproval ? Math.max(approvalRoles.length, 1) : 0,
            defaultAssigneeId,
            defaultUnitId,
            sortOrder: Number.isFinite(sortOrderInput) && sortOrderInput > 0 ? sortOrderInput : (lastTemplate?.sortOrder ?? 0) + 1,
          },
        });

      if (requiresApproval && approvalRoles.length > 0) {
        await tx.issueTemplateApprovalStep.createMany({
          data: approvalRoles.map((role, index) => ({
            templateId: template.id,
            role,
            sortOrder: index + 1,
          })),
        });
      }
    });

    revalidatePath("/admin/workflows");
    revalidatePath("/admin");
    revalidatePath("/request");
    return { status: "success", message: "Kategori eklendi" };
  } catch {
    return { status: "error", message: "Kategori eklenemedi" };
  }
}

export async function updateIssueTemplateDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const templateId = Number(formData.get("templateId"));
    const title = (formData.get("title") as string | null)?.trim() ?? "";
    const description = ((formData.get("description") as string | null)?.trim() ?? "") || null;
    const requestCategoryKey = ((formData.get("requestCategoryKey") as string | null)?.trim() ?? "") || null;
    const serviceAreaKey = ((formData.get("serviceAreaKey") as string | null)?.trim() ?? "") || null;
    const groupId = Number(formData.get("groupId"));
    const sortOrder = Number(formData.get("sortOrder") || 0);

    if (!templateId || !title || !groupId) {
      return { status: "error", message: "Kategori bilgileri eksik" };
    }

    await prisma.issueTemplate.update({
      where: { id: templateId },
      data: {
        title,
        description,
        requestCategoryKey,
        serviceAreaKey,
        groupId,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      },
    });

    revalidatePath("/admin/workflows");
    revalidatePath("/admin");
    revalidatePath("/request");
    return { status: "success", message: "Kategori güncellendi" };
  } catch {
    return { status: "error", message: "Kategori güncellenemedi" };
  }
}

export async function deleteIssueTemplateDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const templateId = Number(formData.get("templateId"));

    if (!templateId) {
      return { status: "error", message: "Kategori seçilmedi" };
    }

    const usage = await prisma.issueTemplate.findUnique({
      where: { id: templateId },
      select: {
        _count: {
          select: {
            tickets: true,
            operationTypes: true,
          },
        },
      },
    });

    if (!usage) {
      return { status: "error", message: "Kategori bulunamadı" };
    }

    if (usage._count.tickets > 0 || usage._count.operationTypes > 0) {
      return { status: "error", message: "Bu kategori kayıt veya işlem tiplerinde kullanılıyor. Önce bağlı alanları temizleyin." };
    }

    await prisma.issueTemplate.delete({
      where: { id: templateId },
    });

    revalidatePath("/admin/workflows");
    revalidatePath("/admin");
    revalidatePath("/request");
    return { status: "success", message: "Kategori silindi" };
  } catch {
    return { status: "error", message: "Kategori silinemedi" };
  }
}

export async function updateIssueTemplateDynamicSettings(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const templateId = Number(formData.get("templateId"));
    const discoveryRequired = parseBoolean(formData.get("discoveryRequired"));
    const intakeSchemaJson = parseJsonText(formData.get("intakeSchemaJson"), "Talep giriş şeması");

    if (!templateId) {
      return { status: "error", message: "Kategori seçilmedi" };
    }

    await prisma.issueTemplate.update({
      where: { id: templateId },
      data: {
        discoveryRequired,
        intakeSchemaJson: intakeSchemaJson ?? Prisma.JsonNull,
      },
    });

    revalidateWorkflowPaths();
    return { status: "success", message: "Dinamik akış ayarları kaydedildi" };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Dinamik akış ayarları kaydedilemedi" };
  }
}

export async function upsertTemplateWorkflowDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const templateId = Number(formData.get("templateId"));
    const workflowDefinitionId = ((formData.get("workflowDefinitionId") as string | null)?.trim() ?? "") || null;
    const title = ((formData.get("workflowName") as string | null)?.trim() ?? "") || "";
    const description = ((formData.get("workflowDescription") as string | null)?.trim() ?? "") || null;
    const schemaJson = parseJsonText(formData.get("schemaJson"), "Workflow şeması");
    const parsedWorkflowSchema = parseWorkflowSchema(schemaJson);
    const publish = parseBoolean(formData.get("publish"));

    if (!templateId || !title) {
      return { status: "error", message: "Workflow adı ve kategori zorunlu" };
    }

    const template = await prisma.issueTemplate.findUnique({
      where: { id: templateId },
      select: { id: true, title: true, defaultWorkflowDefinitionId: true },
    });

    if (!template) {
      return { status: "error", message: "Kategori bulunamadı" };
    }

    await prisma.$transaction(async (tx) => {
      const definition =
        workflowDefinitionId
          ? await tx.workflowDefinition.update({
              where: { id: workflowDefinitionId },
              data: {
                name: title,
                description,
                isActive: true,
              },
            })
          : await tx.workflowDefinition.create({
              data: {
                code: buildTemplateWorkflowCode(template.title, template.id),
                name: title,
                description,
                scopeType: WorkflowDefinitionScopeType.TEMPLATE,
                scopeRef: String(template.id),
                isActive: true,
              },
            });

      if (!template.defaultWorkflowDefinitionId || template.defaultWorkflowDefinitionId !== definition.id) {
        await tx.issueTemplate.update({
          where: { id: template.id },
          data: {
            defaultWorkflowDefinitionId: definition.id,
          },
        });
      }

      const latestVersion = await tx.workflowVersion.findFirst({
        where: { workflowDefinitionId: definition.id },
        orderBy: { versionNo: "desc" },
        select: { versionNo: true },
      });

      if (publish) {
        await tx.workflowVersion.updateMany({
          where: {
            workflowDefinitionId: definition.id,
            status: WorkflowVersionStatus.PUBLISHED,
          },
          data: {
            status: WorkflowVersionStatus.RETIRED,
          },
        });
      }

      const workflowVersion = await tx.workflowVersion.create({
        data: {
          workflowDefinitionId: definition.id,
          versionNo: (latestVersion?.versionNo ?? 0) + 1,
          status: publish ? WorkflowVersionStatus.PUBLISHED : WorkflowVersionStatus.DRAFT,
          schemaJson: schemaJson ?? Prisma.JsonNull,
          publishedAt: publish ? new Date() : null,
        },
      });

      if (parsedWorkflowSchema) {
        const createdNodes = await Promise.all(
          parsedWorkflowSchema.nodes.map((node) =>
            tx.workflowNode.create({
              data: {
                workflowVersionId: workflowVersion.id,
                nodeKey: node.key,
                nodeType: node.type,
                name: node.name,
                lane: node.lane ?? null,
                sortHint: node.sortHint,
                configJson: node.configJson,
              },
              select: {
                id: true,
                nodeKey: true,
              },
            }),
          ),
        );

        const nodeIdMap = new Map(createdNodes.map((node) => [node.nodeKey, node.id]));

        await Promise.all(
          parsedWorkflowSchema.transitions.map((transition) =>
            tx.workflowTransition.create({
              data: {
                workflowVersionId: workflowVersion.id,
                fromNodeId: nodeIdMap.get(transition.from)!,
                toNodeId: nodeIdMap.get(transition.to)!,
                transitionType: transition.type,
                conditionExpr: transition.conditionExpr,
                priority: transition.priority,
              },
            }),
          ),
        );
      }
    });

    revalidateWorkflowPaths();
    return { status: "success", message: publish ? "Workflow yayınlandı" : "Workflow taslağı kaydedildi" };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Workflow kaydedilemedi" };
  }
}

export async function createWorkflowRuleDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const workflowVersionId = ((formData.get("workflowVersionId") as string | null)?.trim() ?? "") || "";
    const name = ((formData.get("name") as string | null)?.trim() ?? "") || "";
    const stage = formData.get("stage") as WorkflowRuleStage;
    const actionType = formData.get("actionType") as WorkflowRuleActionType;
    const conditionExpr = ((formData.get("conditionExpr") as string | null)?.trim() ?? "") || "";
    const priority = Number(formData.get("priority") || 0);
    const actionPayloadJson = parseJsonText(formData.get("actionPayloadJson"), "Rule aksiyon verisi");

    if (
      !workflowVersionId ||
      !name ||
      !conditionExpr ||
      !Object.values(WorkflowRuleStage).includes(stage) ||
      !Object.values(WorkflowRuleActionType).includes(actionType)
    ) {
      return { status: "error", message: "Kural bilgileri eksik veya geçersiz" };
    }

    await prisma.workflowRule.create({
      data: {
        workflowVersionId,
        ruleKey: buildWorkflowRuleKey(name),
        name,
        stage,
        priority: Number.isFinite(priority) ? priority : 0,
        conditionExpr,
        actionType,
        actionPayloadJson: actionPayloadJson ?? Prisma.JsonNull,
        isActive: true,
      },
    });

    revalidateWorkflowPaths();
    return { status: "success", message: "Kural eklendi" };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Kural eklenemedi" };
  }
}

export async function updateWorkflowRuleDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const ruleId = ((formData.get("ruleId") as string | null)?.trim() ?? "") || "";
    const name = ((formData.get("name") as string | null)?.trim() ?? "") || "";
    const stage = formData.get("stage") as WorkflowRuleStage;
    const actionType = formData.get("actionType") as WorkflowRuleActionType;
    const conditionExpr = ((formData.get("conditionExpr") as string | null)?.trim() ?? "") || "";
    const priority = Number(formData.get("priority") || 0);
    const isActive = parseBoolean(formData.get("isActive"));
    const actionPayloadJson = parseJsonText(formData.get("actionPayloadJson"), "Rule aksiyon verisi");

    if (
      !ruleId ||
      !name ||
      !conditionExpr ||
      !Object.values(WorkflowRuleStage).includes(stage) ||
      !Object.values(WorkflowRuleActionType).includes(actionType)
    ) {
      return { status: "error", message: "Kural bilgileri eksik veya geçersiz" };
    }

    await prisma.workflowRule.update({
      where: { id: ruleId },
      data: {
        name,
        stage,
        actionType,
        conditionExpr,
        priority: Number.isFinite(priority) ? priority : 0,
        isActive,
        actionPayloadJson: actionPayloadJson ?? Prisma.JsonNull,
      },
    });

    revalidateWorkflowPaths();
    return { status: "success", message: "Kural güncellendi" };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Kural güncellenemedi" };
  }
}

export async function deleteWorkflowRuleDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const ruleId = ((formData.get("ruleId") as string | null)?.trim() ?? "") || "";

    if (!ruleId) {
      return { status: "error", message: "Kural seçilmedi" };
    }

    await prisma.workflowRule.delete({
      where: { id: ruleId },
    });

    revalidateWorkflowPaths();
    return { status: "success", message: "Kural silindi" };
  } catch {
    return { status: "error", message: "Kural silinemedi" };
  }
}

export async function createWorkflowPresetDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const name = ((formData.get("name") as string | null)?.trim() ?? "") || "";
    const description = ((formData.get("description") as string | null)?.trim() ?? "") || null;
    const intakeSchemaJson = parseJsonText(formData.get("intakeSchemaJson"), "Preset talep giris semasi");
    const workflowSchemaJson = parseJsonText(formData.get("workflowSchemaJson"), "Preset workflow semasi");
    const isActive = parseBoolean(formData.get("isActive"));

    if (!name) {
      return { status: "error", message: "Preset adi zorunlu" };
    }

    parseWorkflowSchema(workflowSchemaJson);

    await prisma.workflowPreset.create({
      data: {
        key: buildWorkflowPresetKey(name),
        name,
        description,
        intakeSchemaJson: intakeSchemaJson ?? Prisma.JsonNull,
        workflowSchemaJson: workflowSchemaJson ?? Prisma.JsonNull,
        isActive,
      },
    });

    revalidateWorkflowPaths();
    return { status: "success", message: "Preset eklendi" };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Preset eklenemedi" };
  }
}

export async function updateWorkflowPresetDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const presetId = ((formData.get("presetId") as string | null)?.trim() ?? "") || "";
    const name = ((formData.get("name") as string | null)?.trim() ?? "") || "";
    const description = ((formData.get("description") as string | null)?.trim() ?? "") || null;
    const intakeSchemaJson = parseJsonText(formData.get("intakeSchemaJson"), "Preset talep giris semasi");
    const workflowSchemaJson = parseJsonText(formData.get("workflowSchemaJson"), "Preset workflow semasi");
    const isActive = parseBoolean(formData.get("isActive"));

    if (!presetId || !name) {
      return { status: "error", message: "Preset bilgileri eksik" };
    }

    parseWorkflowSchema(workflowSchemaJson);

    await prisma.workflowPreset.update({
      where: { id: presetId },
      data: {
        name,
        description,
        intakeSchemaJson: intakeSchemaJson ?? Prisma.JsonNull,
        workflowSchemaJson: workflowSchemaJson ?? Prisma.JsonNull,
        isActive,
      },
    });

    revalidateWorkflowPaths();
    return { status: "success", message: "Preset güncellendi" };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Preset güncellenemedi" };
  }
}

export async function deleteWorkflowPresetDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const presetId = ((formData.get("presetId") as string | null)?.trim() ?? "") || "";
    if (!presetId) {
      return { status: "error", message: "Preset secilmedi" };
    }

    await prisma.workflowPreset.delete({
      where: { id: presetId },
    });

    revalidateWorkflowPaths();
    return { status: "success", message: "Preset silindi" };
  } catch {
    return { status: "error", message: "Preset silinemedi" };
  }
}

export async function createIssueGroupDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const name = (formData.get("name") as string | null)?.trim() ?? "";
    const description = ((formData.get("description") as string | null)?.trim() ?? "") || null;
    const sortOrder = Number(formData.get("sortOrder") || 0);

    if (!name) {
      return { status: "error", message: "Grup adı zorunlu" };
    }

    const baseKey = slugifyGroupKey(name) || "grup";
    const key = `${baseKey}_${Date.now().toString().slice(-6)}`;

    await prisma.issueGroup.create({
      data: {
        key,
        name,
        description,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      },
    });

    revalidatePath("/admin/workflows");
    revalidatePath("/admin");
    revalidatePath("/request");
    return { status: "success", message: "Grup eklendi" };
  } catch {
    return { status: "error", message: "Grup eklenemedi" };
  }
}

export async function updateIssueGroupDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const groupId = Number(formData.get("groupId"));
    const name = (formData.get("name") as string | null)?.trim() ?? "";
    const description = ((formData.get("description") as string | null)?.trim() ?? "") || null;
    const sortOrder = Number(formData.get("sortOrder") || 0);

    if (!groupId || !name) {
      return { status: "error", message: "Grup bilgileri eksik" };
    }

    await prisma.issueGroup.update({
      where: { id: groupId },
      data: {
        name,
        description,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      },
    });

    revalidatePath("/admin/workflows");
    revalidatePath("/admin");
    revalidatePath("/request");
    return { status: "success", message: "Grup güncellendi" };
  } catch {
    return { status: "error", message: "Grup güncellenemedi" };
  }
}

export async function deleteIssueGroupDefinition(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireDepartmentSettingsAccess();

    const groupId = Number(formData.get("groupId"));

    if (!groupId) {
      return { status: "error", message: "Grup seçilmedi" };
    }

    const usage = await prisma.issueGroup.findUnique({
      where: { id: groupId },
      select: {
        _count: {
          select: {
            templates: true,
            tickets: true,
          },
        },
      },
    });

    if (!usage) {
      return { status: "error", message: "Grup bulunamadı" };
    }

    if (usage._count.templates > 0 || usage._count.tickets > 0) {
      return { status: "error", message: "Bu grup kategorilerde veya kayıtlarda kullanılıyor. Önce bağlı kayıtları temizleyin." };
    }

    await prisma.issueGroup.delete({
      where: { id: groupId },
    });

    revalidatePath("/admin/workflows");
    revalidatePath("/admin");
    revalidatePath("/request");
    return { status: "success", message: "Grup silindi" };
  } catch {
    return { status: "error", message: "Grup silinemedi" };
  }
}

export async function createOperationType(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    const label = (formData.get("label") as string)?.trim();
    const codeInput = (formData.get("code") as string)?.trim();
    const description = (formData.get("description") as string)?.trim() || null;
    const submittedUnitId = (formData.get("unitId") as string)?.trim() || null;
    const requestClassRaw = (formData.get("requestClass") as string)?.trim() || "";
    const issueTemplateIdRaw = (formData.get("issueTemplateId") as string)?.trim() || "";
    const allowedNextStatus = formData.get("allowedNextStatus") as TicketStatus;
    const requiresNote = formData.get("requiresNote") === "true";
    const sortOrder = Number(formData.get("sortOrder") || 0);

    const unitId = actor.role === UserRole.UNIT_MANAGER ? actor.managedUnitId : submittedUnitId;

    if (!label || !allowedNextStatus) {
      return { status: "error", message: "Etiket ve hedef durum zorunlu" };
    }

    if (actor.role === UserRole.UNIT_MANAGER && !unitId) {
      return { status: "error", message: "Departman yöneticisi sadece kendi birimi için işlem tipi ekleyebilir" };
    }

    if (!Object.values(TicketStatus).includes(allowedNextStatus)) {
      return { status: "error", message: "Geçersiz hedef durum" };
    }

    const requestClass =
      requestClassRaw && Object.values(RequestClass).includes(requestClassRaw as RequestClass)
        ? (requestClassRaw as RequestClass)
        : null;
    const issueTemplateId = issueTemplateIdRaw ? Number(issueTemplateIdRaw) : null;
    const code =
      codeInput ||
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");

    await prisma.operationType.create({
      data: {
        code,
        label,
        description,
        unitId,
        requestClass,
        issueTemplateId,
        allowedNextStatus,
        requiresNote,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      },
    });

    revalidatePath("/admin/operation-types");
    revalidatePath("/admin");
    return { status: "success", message: "İşlem tipi eklendi" };
  } catch {
    return { status: "error", message: "İşlem tipi eklenemedi" };
  }
}

export async function updateOperationType(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    const operationTypeId = (formData.get("operationTypeId") as string)?.trim();
    const label = (formData.get("label") as string)?.trim();
    const code = (formData.get("code") as string)?.trim();
    const description = (formData.get("description") as string)?.trim() || null;
    const submittedUnitId = (formData.get("unitId") as string)?.trim() || null;
    const requestClassRaw = (formData.get("requestClass") as string)?.trim() || "";
    const issueTemplateIdRaw = (formData.get("issueTemplateId") as string)?.trim() || "";
    const allowedNextStatus = formData.get("allowedNextStatus") as TicketStatus;
    const requiresNote = formData.get("requiresNote") === "true";
    const isActive = formData.get("isActive") === "true";
    const sortOrder = Number(formData.get("sortOrder") || 0);

    const existing = await prisma.operationType.findUnique({
      where: { id: operationTypeId || "" },
      select: { id: true, unitId: true },
    });

    if (!existing) {
      return { status: "error", message: "İşlem tipi bulunamadı" };
    }

    if (actor.role === UserRole.UNIT_MANAGER && existing.unitId !== null && existing.unitId !== actor.managedUnitId) {
      return { status: "error", message: "Sadece kendi biriminize ait veya global işlem tiplerini düzenleyebilirsiniz" };
    }

    const unitId = actor.role === UserRole.UNIT_MANAGER ? actor.managedUnitId : submittedUnitId;

    if (!operationTypeId || !label || !code || !allowedNextStatus) {
      return { status: "error", message: "Eksik bilgi" };
    }

    if (!Object.values(TicketStatus).includes(allowedNextStatus)) {
      return { status: "error", message: "Geçersiz hedef durum" };
    }

    const requestClass =
      requestClassRaw && Object.values(RequestClass).includes(requestClassRaw as RequestClass)
        ? (requestClassRaw as RequestClass)
        : null;
    const issueTemplateId = issueTemplateIdRaw ? Number(issueTemplateIdRaw) : null;

    await prisma.operationType.update({
      where: { id: operationTypeId },
      data: {
        code,
        label,
        description,
        unitId,
        requestClass,
        issueTemplateId,
        allowedNextStatus,
        requiresNote,
        isActive,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      },
    });

    revalidatePath("/admin/operation-types");
    revalidatePath("/admin");
    return { status: "success", message: "İşlem tipi güncellendi" };
  } catch {
    return { status: "error", message: "İşlem tipi güncellenemedi" };
  }
}

export async function deleteOperationType(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireDepartmentSettingsAccess();

    const operationTypeId = (formData.get("operationTypeId") as string)?.trim();

    if (!operationTypeId) {
      return { status: "error", message: "İşlem tipi seçilmedi" };
    }

    if (actor.role === UserRole.UNIT_MANAGER) {
      const existing = await prisma.operationType.findUnique({
        where: { id: operationTypeId },
        select: { unitId: true },
      });

      if (!existing || (existing.unitId !== null && existing.unitId !== actor.managedUnitId)) {
        return { status: "error", message: "Sadece kendi biriminize ait veya global işlem tiplerini silebilirsiniz" };
      }
    }

    await prisma.operationType.delete({
      where: { id: operationTypeId },
    });

    revalidatePath("/admin/operation-types");
    revalidatePath("/admin");
    return { status: "success", message: "İşlem tipi silindi" };
  } catch {
    return { status: "error", message: "İşlem tipi silinemedi" };
  }
}

export async function createServiceTargetPolicy(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireServiceTargetAccess();

    const name = ((formData.get("name") as string | null)?.trim() ?? "");
    const description = ((formData.get("description") as string | null)?.trim() ?? "") || null;
    const submittedUnitId = ((formData.get("unitId") as string | null)?.trim() ?? "") || null;
    const issueTemplateIdRaw = ((formData.get("issueTemplateId") as string | null)?.trim() ?? "");
    const requestClassRaw = ((formData.get("requestClass") as string | null)?.trim() ?? "");
    const priorityRaw = ((formData.get("priority") as string | null)?.trim() ?? "");
    const metric = formData.get("metric") as ServiceTargetMetric;
    const targetMinutes = Number(formData.get("targetMinutes") || 0);
    const warningMinutesRaw = ((formData.get("warningMinutes") as string | null)?.trim() ?? "");
    const warningMinutes = warningMinutesRaw ? Number(warningMinutesRaw) : null;
    const pauseOnWaiting = parseBoolean(formData.get("pauseOnWaiting"));
    const sortOrder = Number(formData.get("sortOrder") || 0);
    const unitId = isUnitScopedServiceTargetActor(actor.role) ? actor.managedUnitId : submittedUnitId;

    if (!name || !Object.values(ServiceTargetMetric).includes(metric)) {
      return { status: "error", message: "Hedef adı ve hedef tipi zorunlu" };
    }

    if (!Number.isFinite(targetMinutes) || targetMinutes <= 0) {
      return { status: "error", message: "Hedef süresi dakika olarak pozitif bir sayı olmalı" };
    }

    if (warningMinutes !== null && (!Number.isFinite(warningMinutes) || warningMinutes <= 0 || warningMinutes >= targetMinutes)) {
      return { status: "error", message: "Uyarı süresi hedef süreden küçük pozitif bir dakika değeri olmalı" };
    }

    if (isUnitScopedServiceTargetActor(actor.role) && !unitId) {
      return { status: "error", message: "Bu rol sadece kendi birimi için hedef tanımlayabilir" };
    }

    const issueTemplateId = issueTemplateIdRaw ? Number(issueTemplateIdRaw) : null;
    const requestClass =
      requestClassRaw && Object.values(RequestClass).includes(requestClassRaw as RequestClass)
        ? (requestClassRaw as RequestClass)
        : null;
    const priority =
      priorityRaw && Object.values(TicketPriority).includes(priorityRaw as TicketPriority)
        ? (priorityRaw as TicketPriority)
        : null;

    await prisma.serviceTargetPolicy.create({
      data: {
        name,
        description,
        unitId,
        issueTemplateId,
        requestClass,
        priority,
        metric,
        targetMinutes,
        warningMinutes,
        pauseOnWaiting,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      },
    });

    revalidatePath("/admin");
    return { status: "success", message: "Hizmet hedefi eklendi" };
  } catch {
    return { status: "error", message: "Hizmet hedefi eklenemedi" };
  }
}

export async function updateServiceTargetPolicy(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireServiceTargetAccess();

    const policyId = ((formData.get("policyId") as string | null)?.trim() ?? "");
    const name = ((formData.get("name") as string | null)?.trim() ?? "");
    const description = ((formData.get("description") as string | null)?.trim() ?? "") || null;
    const submittedUnitId = ((formData.get("unitId") as string | null)?.trim() ?? "") || null;
    const issueTemplateIdRaw = ((formData.get("issueTemplateId") as string | null)?.trim() ?? "");
    const requestClassRaw = ((formData.get("requestClass") as string | null)?.trim() ?? "");
    const priorityRaw = ((formData.get("priority") as string | null)?.trim() ?? "");
    const metric = formData.get("metric") as ServiceTargetMetric;
    const targetMinutes = Number(formData.get("targetMinutes") || 0);
    const warningMinutesRaw = ((formData.get("warningMinutes") as string | null)?.trim() ?? "");
    const warningMinutes = warningMinutesRaw ? Number(warningMinutesRaw) : null;
    const pauseOnWaiting = parseBoolean(formData.get("pauseOnWaiting"));
    const isActive = parseBoolean(formData.get("isActive"));
    const sortOrder = Number(formData.get("sortOrder") || 0);

    const existing = await prisma.serviceTargetPolicy.findUnique({
      where: { id: policyId || "" },
      select: { unitId: true },
    });

    if (!existing) {
      return { status: "error", message: "Hizmet hedefi bulunamadı" };
    }

    if (isUnitScopedServiceTargetActor(actor.role) && existing.unitId !== null && existing.unitId !== actor.managedUnitId) {
      return { status: "error", message: "Sadece kendi biriminize ait veya global hedefleri düzenleyebilirsiniz" };
    }

    const unitId = isUnitScopedServiceTargetActor(actor.role) ? actor.managedUnitId : submittedUnitId;

    if (!name || !Object.values(ServiceTargetMetric).includes(metric)) {
      return { status: "error", message: "Hedef adı ve hedef tipi zorunlu" };
    }

    if (!Number.isFinite(targetMinutes) || targetMinutes <= 0) {
      return { status: "error", message: "Hedef süresi dakika olarak pozitif bir sayı olmalı" };
    }

    if (warningMinutes !== null && (!Number.isFinite(warningMinutes) || warningMinutes <= 0 || warningMinutes >= targetMinutes)) {
      return { status: "error", message: "Uyarı süresi hedef süreden küçük pozitif bir dakika değeri olmalı" };
    }

    const issueTemplateId = issueTemplateIdRaw ? Number(issueTemplateIdRaw) : null;
    const requestClass =
      requestClassRaw && Object.values(RequestClass).includes(requestClassRaw as RequestClass)
        ? (requestClassRaw as RequestClass)
        : null;
    const priority =
      priorityRaw && Object.values(TicketPriority).includes(priorityRaw as TicketPriority)
        ? (priorityRaw as TicketPriority)
        : null;

    await prisma.serviceTargetPolicy.update({
      where: { id: policyId },
      data: {
        name,
        description,
        unitId,
        issueTemplateId,
        requestClass,
        priority,
        metric,
        targetMinutes,
        warningMinutes,
        pauseOnWaiting,
        isActive,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      },
    });

    revalidatePath("/admin");
    return { status: "success", message: "Hizmet hedefi güncellendi" };
  } catch {
    return { status: "error", message: "Hizmet hedefi güncellenemedi" };
  }
}

export async function deleteServiceTargetPolicy(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    const actor = await requireServiceTargetAccess();
    const policyId = ((formData.get("policyId") as string | null)?.trim() ?? "");

    if (!policyId) {
      return { status: "error", message: "Hizmet hedefi seçilmedi" };
    }

    const existing = await prisma.serviceTargetPolicy.findUnique({
      where: { id: policyId },
      select: { unitId: true },
    });

    if (!existing) {
      return { status: "error", message: "Hizmet hedefi bulunamadı" };
    }

    if (isUnitScopedServiceTargetActor(actor.role) && existing.unitId !== actor.managedUnitId) {
      return { status: "error", message: "Sadece kendi biriminize ait hedefleri silebilirsiniz" };
    }

    await prisma.serviceTargetPolicy.delete({
      where: { id: policyId },
    });

    revalidatePath("/admin");
    return { status: "success", message: "Hizmet hedefi silindi" };
  } catch {
    return { status: "error", message: "Hizmet hedefi silinemedi" };
  }
}

export async function importUsersFromExcel(
  _prevState: ImportActionState,
  formData: FormData
): Promise<ImportActionState> {
  try {
    await requireImportAccess();

    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return { status: "error", message: "İçe aktarılacak Excel dosyasını seçin" };
    }

    if (!file.name.toLocaleLowerCase("tr-TR").endsWith(".xlsx")) {
      return { status: "error", message: "Lütfen .xlsx uzantılı Excel dosyası yükleyin" };
    }

    const parsed = await parseUserImportWorkbook(await file.arrayBuffer());
    const errors = [...parsed.errors];

    if (parsed.rows.length === 0) {
      return { status: "error", message: "Excel dosyasında içe aktarılacak satır bulunamadı" };
    }

    const emailRows = new Map<string, number>();
    const importEmails = new Set<string>();

    for (const row of parsed.rows) {
      const email = normalizeEmail(row.email);
      if (email) {
        importEmails.add(email);
        const previousRow = emailRows.get(email);
        if (previousRow) {
          errors.push(`Satır ${row.rowNumber}: Bu e-posta satır ${previousRow} ile tekrar ediyor.`);
        } else {
          emailRows.set(email, row.rowNumber);
        }
      }
    }

    const units = await prisma.unit.findMany({
      select: { id: true, name: true },
    });
    const unitByName = new Map(units.map((unit) => [normalizeLookup(unit.name), unit]));

    const lookupEmails = [...importEmails];
    const existingUsers = lookupEmails.length
      ? await prisma.user.findMany({
          where: { email: { in: lookupEmails } },
          select: { id: true, email: true },
        })
      : [];
    const existingUserByEmail = new Map(existingUsers.map((user) => [normalizeEmail(user.email), user]));

    const preparedRows: Array<{
      fullName: string;
      email: string;
      password: string;
      role: UserRole;
      unitId: string | null;
      isActive: boolean;
      existingUserId: string | null;
    }> = [];

    for (const row of parsed.rows) {
      const email = normalizeEmail(row.email);
      const role = parseImportRole(row.role);
      const isActive = parseImportBoolean(row.isActive);
      const unitName = normalizeLookup(row.unitName);
      const unit = unitName ? unitByName.get(unitName) : null;
      const existingUser = existingUserByEmail.get(email) ?? null;
      const fullName = row.fullName.trim();
      const password = row.password.trim();

      if (!email.includes("@")) {
        errors.push(`Satır ${row.rowNumber}: E-posta geçerli görünmüyor.`);
      }

      if (!fullName) {
        errors.push(`Satır ${row.rowNumber}: Ad Soyad zorunlu.`);
      }

      if (!role) {
        errors.push(`Satır ${row.rowNumber}: Rol geçersiz. USER, MANAGER, UNIT_MANAGER, DIRECTOR veya ADMIN kullanın.`);
      }

      if (isActive === null) {
        errors.push(`Satır ${row.rowNumber}: Aktif Mi alanı Evet/Hayır olmalı.`);
      }

      if (unitName && !unit) {
        errors.push(`Satır ${row.rowNumber}: "${row.unitName}" departmanı bulunamadı.`);
      }

      if (!existingUser && password.length < 4) {
        errors.push(`Satır ${row.rowNumber}: Yeni kullanıcı için en az 4 karakterli geçici şifre zorunlu.`);
      }

      if (password && password.length < 4) {
        errors.push(`Satır ${row.rowNumber}: Geçici şifre en az 4 karakter olmalı.`);
      }

      if (role && isActive !== null) {
        preparedRows.push({
          fullName,
          email,
          password,
          role,
          unitId: unit?.id ?? null,
          isActive,
          existingUserId: existingUser?.id ?? null,
        });
      }
    }

    if (errors.length > 0) {
      return {
        status: "error",
        message: "İçe aktarma başlamadı. Önce Excel dosyasındaki hataları düzeltin.",
        summary: {
          totalRows: parsed.rows.length,
          created: 0,
          updated: 0,
          skipped: 0,
          errors: errors.slice(0, 80),
        },
      };
    }

    let created = 0;
    let updated = 0;

    await prisma.$transaction(async (tx) => {
      const userIdByEmail = new Map<string, string>();

      for (const row of preparedRows) {
        const data = {
          fullName: row.fullName,
          role: row.role,
          unitId: row.unitId,
          isActive: row.isActive,
          ...(row.password ? { passwordHash: hashPassword(row.password) } : {}),
        };

        if (row.existingUserId) {
          const user = await tx.user.update({
            where: { id: row.existingUserId },
            data,
            select: { id: true },
          });
          userIdByEmail.set(row.email, user.id);
          updated += 1;
        } else {
          const user = await tx.user.create({
            data: {
              email: row.email,
              ...data,
              passwordHash: hashPassword(row.password),
            },
            select: { id: true },
          });
          userIdByEmail.set(row.email, user.id);
          created += 1;
        }
      }

      const allUsers = await tx.user.findMany({
        where: { email: { in: lookupEmails } },
        select: { id: true, email: true },
      });

      for (const user of allUsers) {
        userIdByEmail.set(normalizeEmail(user.email), user.id);
      }
    });

    revalidatePath("/admin");
    revalidatePath("/admin/users");
    revalidatePath("/");

    return {
      status: "success",
      message: `${created} kullanıcı oluşturuldu, ${updated} kullanıcı güncellendi.`,
      summary: {
        totalRows: parsed.rows.length,
        created,
        updated,
        skipped: 0,
        errors: [],
      },
    };
  } catch (error) {
    console.error("User import failed", error);
    return {
      status: "error",
      message: error instanceof Error ? `İçe aktarma tamamlanamadı: ${error.message}` : "İçe aktarma tamamlanamadı",
    };
  }
}

export async function saveRolePermissions(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireGlobalSettingsAccess();

    const validPermissionKeys = new Set(permissionDefinitions.map((permission) => permission.key));
    const roles = Object.values(UserRole);

    await prisma.$transaction(async (tx) => {
      for (const role of roles) {
        for (const permissionKey of validPermissionKeys) {
          const enabled = formData.get(`permission:${role}:${permissionKey}`) === "on";
          await tx.rolePermission.upsert({
            where: {
              role_permissionKey: {
                role,
                permissionKey,
              },
            },
            update: {
              enabled,
            },
            create: {
              role,
              permissionKey,
              enabled,
            },
          });
        }
      }
    });

    revalidatePath("/admin");
    return { status: "success", message: "Rol yetkileri kaydedildi" };
  } catch {
    return { status: "error", message: "Rol yetkileri kaydedilemedi" };
  }
}

export async function saveEmailSettings(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireGlobalSettingsAccess();

    const current = await prisma.appSettings.findUnique({
      where: { key: GLOBAL_APP_SETTINGS_KEY },
    });

    const directorApproverId = ((formData.get("directorApproverId") as string | null)?.trim() ?? "") || null;
    const fallbackAssigneeId = ((formData.get("fallbackAssigneeId") as string | null)?.trim() ?? "") || null;
    const hrUnitId = ((formData.get("hrUnitId") as string | null)?.trim() ?? "") || null;
    const emailEnabled = parseBoolean(formData.get("emailEnabled"));
    const emailAuthMode = (formData.get("emailAuthMode") as EmailAuthMode) || EmailAuthMode.BASIC_SMTP;
    const mailFrom = ((formData.get("mailFrom") as string | null)?.trim() ?? "");
    const smtpHost = ((formData.get("smtpHost") as string | null)?.trim() ?? "");
    const smtpPort = Number(formData.get("smtpPort") || 587);
    const smtpSecure = parseBoolean(formData.get("smtpSecure"));
    const smtpUsername = ((formData.get("smtpUsername") as string | null)?.trim() ?? "");
    const smtpPasswordInput = ((formData.get("smtpPassword") as string | null) ?? "").trim();
    const oauthTenantId = ((formData.get("oauthTenantId") as string | null)?.trim() ?? "");
    const oauthClientId = ((formData.get("oauthClientId") as string | null)?.trim() ?? "");
    const oauthClientSecretInput = ((formData.get("oauthClientSecret") as string | null) ?? "").trim();
    const oauthSenderEmail = ((formData.get("oauthSenderEmail") as string | null)?.trim().toLowerCase() ?? "");
    const assigneeSubjectTemplate = ((formData.get("assigneeSubjectTemplate") as string | null) ?? "").trim();
    const assigneeHtmlTemplate = ((formData.get("assigneeHtmlTemplate") as string | null) ?? "").trim();
    const requesterSubjectTemplate = ((formData.get("requesterSubjectTemplate") as string | null) ?? "").trim();
    const requesterHtmlTemplate = ((formData.get("requesterHtmlTemplate") as string | null) ?? "").trim();
    const activityRequesterSubjectTemplate = ((formData.get("activityRequesterSubjectTemplate") as string | null) ?? "").trim();
    const activityRequesterHtmlTemplate = ((formData.get("activityRequesterHtmlTemplate") as string | null) ?? "").trim();
    const activityAssigneeSubjectTemplate = ((formData.get("activityAssigneeSubjectTemplate") as string | null) ?? "").trim();
    const activityAssigneeHtmlTemplate = ((formData.get("activityAssigneeHtmlTemplate") as string | null) ?? "").trim();
    const sessionMaxAgeMinutes = parsePositiveInteger(formData.get("sessionMaxAgeMinutes"), 480, 5, 7 * 24 * 60);
    const sessionUpdateAgeMinutes = parsePositiveInteger(
      formData.get("sessionUpdateAgeMinutes"),
      30,
      1,
      sessionMaxAgeMinutes
    );
    const requestCategoriesJson = ((formData.get("requestCategoriesJson") as string | null) ?? "").trim();
    const serviceAreasJson = ((formData.get("serviceAreasJson") as string | null) ?? "").trim();
    const uiLabelsJson = ((formData.get("uiLabelsJson") as string | null) ?? "").trim();

    if (directorApproverId) {
      const directorApprover = await prisma.user.findUnique({
        where: { id: directorApproverId, isActive: true },
        select: { id: true },
      });

      if (!directorApprover) {
        return { status: "error", message: "Seçilen direktör bulunamadı" };
      }
    }

    if (fallbackAssigneeId) {
      const fallbackAssignee = await prisma.user.findUnique({
        where: { id: fallbackAssigneeId, isActive: true },
        select: { id: true },
      });

      if (!fallbackAssignee) {
        return { status: "error", message: "Seçilen yedek sorumlu bulunamadı" };
      }
    }

    if (hrUnitId) {
      const hrUnit = await prisma.unit.findUnique({
        where: { id: hrUnitId },
        select: { id: true },
      });

      if (!hrUnit) {
        return { status: "error", message: "Seçilen İK birimi bulunamadı" };
      }
    }

    try {
      if (requestCategoriesJson) JSON.parse(requestCategoriesJson);
      if (serviceAreasJson) JSON.parse(serviceAreasJson);
      if (uiLabelsJson) JSON.parse(uiLabelsJson);
    } catch {
      return { status: "error", message: "JSON tanımlarından biri geçersiz" };
    }

    if (!mailFrom) {
      return { status: "error", message: "Gönderen adresi zorunlu" };
    }

    if (emailAuthMode === EmailAuthMode.BASIC_SMTP) {
      if (!smtpHost || !smtpPort || !smtpUsername || !(smtpPasswordInput || current?.smtpPassword)) {
        return { status: "error", message: "SMTP host, port, kullanıcı ve şifre zorunlu" };
      }
    }

    if (emailAuthMode === EmailAuthMode.OFFICE365_OAUTH2) {
      if (!smtpHost || !smtpPort || !oauthTenantId || !oauthClientId || !(oauthClientSecretInput || current?.oauthClientSecret) || !oauthSenderEmail) {
        return { status: "error", message: "Office 365 OAuth2 alanları eksik" };
      }
    }

    await prisma.appSettings.upsert({
      where: { key: GLOBAL_APP_SETTINGS_KEY },
      create: {
        key: GLOBAL_APP_SETTINGS_KEY,
        directorApproverId,
        fallbackAssigneeId,
        hrUnitId,
        emailEnabled,
        emailAuthMode,
        mailFrom,
        smtpHost,
        smtpPort: Number.isFinite(smtpPort) ? smtpPort : 587,
        smtpSecure,
        smtpUsername: smtpUsername || null,
        smtpPassword: smtpPasswordInput || null,
        oauthTenantId: oauthTenantId || null,
        oauthClientId: oauthClientId || null,
        oauthClientSecret: oauthClientSecretInput || null,
        oauthSenderEmail: oauthSenderEmail || null,
        assigneeSubjectTemplate: assigneeSubjectTemplate || null,
        assigneeHtmlTemplate: assigneeHtmlTemplate || null,
        requesterSubjectTemplate: requesterSubjectTemplate || null,
        requesterHtmlTemplate: requesterHtmlTemplate || null,
        activityRequesterSubjectTemplate: activityRequesterSubjectTemplate || null,
        activityRequesterHtmlTemplate: activityRequesterHtmlTemplate || null,
        activityAssigneeSubjectTemplate: activityAssigneeSubjectTemplate || null,
        activityAssigneeHtmlTemplate: activityAssigneeHtmlTemplate || null,
        sessionMaxAgeMinutes,
        sessionUpdateAgeMinutes,
        requestCategoriesJson: requestCategoriesJson || null,
        serviceAreasJson: serviceAreasJson || null,
        uiLabelsJson: uiLabelsJson || null,
      },
      update: {
        directorApproverId,
        fallbackAssigneeId,
        hrUnitId,
        emailEnabled,
        emailAuthMode,
        mailFrom,
        smtpHost,
        smtpPort: Number.isFinite(smtpPort) ? smtpPort : 587,
        smtpSecure,
        smtpUsername: smtpUsername || null,
        smtpPassword: smtpPasswordInput || current?.smtpPassword || null,
        oauthTenantId: oauthTenantId || null,
        oauthClientId: oauthClientId || null,
        oauthClientSecret: oauthClientSecretInput || current?.oauthClientSecret || null,
        oauthSenderEmail: oauthSenderEmail || null,
        assigneeSubjectTemplate: assigneeSubjectTemplate || null,
        assigneeHtmlTemplate: assigneeHtmlTemplate || null,
        requesterSubjectTemplate: requesterSubjectTemplate || null,
        requesterHtmlTemplate: requesterHtmlTemplate || null,
        activityRequesterSubjectTemplate: activityRequesterSubjectTemplate || null,
        activityRequesterHtmlTemplate: activityRequesterHtmlTemplate || null,
        activityAssigneeSubjectTemplate: activityAssigneeSubjectTemplate || null,
        activityAssigneeHtmlTemplate: activityAssigneeHtmlTemplate || null,
        sessionMaxAgeMinutes,
        sessionUpdateAgeMinutes,
        requestCategoriesJson: requestCategoriesJson || null,
        serviceAreasJson: serviceAreasJson || null,
        uiLabelsJson: uiLabelsJson || null,
      },
    });

    revalidatePath("/admin");
    revalidatePath("/request");
    revalidatePath("/signin");
    return { status: "success", message: "Uygulama ve mail ayarları kaydedildi" };
  } catch (error) {
    if (isMissingAppSettingsColumnError(error)) {
      return {
        status: "error",
        message: "Uygulama ayarlarini kaydetmeden once veritabani guncellemesi gerekli. `npm run db:push` veya ilgili manuel SQL dosyasini uygulayin.",
      };
    }
    return { status: "error", message: "Mail ayarları kaydedilemedi" };
  }
}

export async function sendTestEmailAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireGlobalSettingsAccess();

    const recipient = ((formData.get("testRecipient") as string | null)?.trim().toLowerCase() ?? "");
    if (!recipient) {
      return { status: "error", message: "Test alıcı adresi zorunlu" };
    }

    await sendEmail({
      to: recipient,
      subject: "IT Ticket test maili",
      text: "Bu e-posta IT Ticket uygulamasının test gönderimidir.",
      html: "<p>Bu e-posta <strong>IT Ticket</strong> uygulamasının test gönderimidir.</p>",
    });

    return { status: "success", message: "Test maili gönderildi" };
  } catch (error) {
    const detail =
      error instanceof Error && error.message
        ? error.message.slice(0, 220)
        : "Bilinmeyen hata";
    console.error("Test email failed", error);
    return { status: "error", message: `Test maili gönderilemedi: ${detail}` };
  }
}

export async function saveArventoSettings(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireGlobalSettingsAccess();

    const arventoEnabled = parseBoolean(formData.get("arventoEnabled"));
    const arventoApiUrl = ((formData.get("arventoApiUrl") as string | null)?.trim() ?? "") || "https://ws.arvento.com/v1/report.asmx";
    const arventoUsername = ((formData.get("arventoUsername") as string | null)?.trim() ?? "") || null;
    const arventoPin1 = ((formData.get("arventoPin1") as string | null)?.trim() ?? "") || null;
    const arventoPin2 = ((formData.get("arventoPin2") as string | null)?.trim() ?? "") || null;
    const arventoLanguage = ((formData.get("arventoLanguage") as string | null)?.trim() ?? "") || "tr";

    if (arventoEnabled) {
      if (!arventoApiUrl) {
        return { status: "error", message: "Arvento API URL zorunlu" };
      }
      if (!arventoUsername) {
        return { status: "error", message: "Arvento kullanıcı adı zorunlu" };
      }
      if (!arventoPin1) {
        return { status: "error", message: "Arvento PIN 1 zorunlu" };
      }
      if (!arventoPin2) {
        return { status: "error", message: "Arvento PIN 2 zorunlu" };
      }
    }

    await prisma.appSettings.upsert({
      where: { key: GLOBAL_APP_SETTINGS_KEY },
      create: {
        key: GLOBAL_APP_SETTINGS_KEY,
        arventoEnabled,
        arventoApiUrl: arventoApiUrl || null,
        arventoUsername,
        arventoPin1,
        arventoPin2,
        arventoLanguage,
      },
      update: {
        arventoEnabled,
        arventoApiUrl: arventoApiUrl || null,
        arventoUsername,
        arventoPin1,
        arventoPin2,
        arventoLanguage,
      },
    });

    revalidatePath("/admin");
    return { status: "success", message: "Entegrasyon ayarları kaydedildi" };
  } catch (error) {
    console.error("Arvento settings save failed", error);
    return { status: "error", message: "Arvento ayarları kaydedilemedi" };
  }
}

export async function testArventoConnection(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  try {
    await requireGlobalSettingsAccess();

    const rawUrl = ((formData.get("arventoApiUrl") as string | null)?.trim() ?? "") || "https://ws.arvento.com/v1/report.asmx";
    const url = new URL(rawUrl);
    if (!url.searchParams.has("WSDL")) {
      url.search = url.search ? `${url.search}&WSDL` : "WSDL";
    }

    const response = await fetch(url.toString(), { cache: "no-store" });
    if (!response.ok) {
      return { status: "error", message: `Arvento servisine bağlanılamıyor: ${response.status}` };
    }

    const body = await response.text();
    if (!body.includes("wsdl:definitions") && !body.includes("<definitions")) {
      return { status: "error", message: "Arvento servisi beklenen WSDL yanıtını vermedi" };
    }

    return { status: "success", message: "Arvento bağlantısı doğrulandı" };
  } catch (error) {
    const detail = error instanceof Error && error.message ? error.message.slice(0, 220) : "Bilinmeyen hata";
    console.error("Arvento connection test failed", error);
    return { status: "error", message: `Arvento bağlantı testi başarısız: ${detail}` };
  }
}

export async function resetEmailTemplatesAction(
  _prevState: AdminActionState,
  _formData: FormData
): Promise<AdminActionState> {
  try {
    void _prevState;
    void _formData;
    await requireGlobalSettingsAccess();

    await prisma.appSettings.upsert({
      where: { key: GLOBAL_APP_SETTINGS_KEY },
      create: {
        key: GLOBAL_APP_SETTINGS_KEY,
      },
      update: {
        assigneeSubjectTemplate: null,
        assigneeHtmlTemplate: null,
        requesterSubjectTemplate: null,
        requesterHtmlTemplate: null,
        activityRequesterSubjectTemplate: null,
        activityRequesterHtmlTemplate: null,
        activityAssigneeSubjectTemplate: null,
        activityAssigneeHtmlTemplate: null,
      },
    });

    revalidatePath("/admin");
    revalidatePath("/request");
    return { status: "success", message: "Mail şablonları temizlendi" };
  } catch {
    return { status: "error", message: "Mail şablonları temizlenemedi" };
  }
}

export async function resetEmailSettingsAction(
  _prevState: AdminActionState,
  _formData: FormData
): Promise<AdminActionState> {
  try {
    void _prevState;
    void _formData;
    await requireGlobalSettingsAccess();

    await prisma.appSettings.upsert({
      where: { key: GLOBAL_APP_SETTINGS_KEY },
      create: {
        key: GLOBAL_APP_SETTINGS_KEY,
      },
      update: {
        directorApproverId: null,
        fallbackAssigneeId: null,
        hrUnitId: null,
        emailEnabled: false,
        emailAuthMode: EmailAuthMode.BASIC_SMTP,
        mailFrom: null,
        smtpHost: null,
        smtpPort: 587,
        smtpSecure: false,
        smtpUsername: null,
        smtpPassword: null,
        oauthTenantId: null,
        oauthClientId: null,
        oauthClientSecret: null,
        oauthSenderEmail: null,
        assigneeSubjectTemplate: null,
        assigneeHtmlTemplate: null,
        requesterSubjectTemplate: null,
        requesterHtmlTemplate: null,
        activityRequesterSubjectTemplate: null,
        activityRequesterHtmlTemplate: null,
        activityAssigneeSubjectTemplate: null,
        activityAssigneeHtmlTemplate: null,
      },
    });

    revalidatePath("/admin");
    revalidatePath("/request");
    return { status: "success", message: "Mail ayarları sıfırlandı" };
  } catch {
    return { status: "error", message: "Mail ayarları sıfırlanamadı" };
  }
}
