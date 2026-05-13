import { ApprovalRole, UserRole } from "@prisma/client";

export const approvalRoleLabels: Record<ApprovalRole, string> = {
  UNIT_MANAGER: "Departman yöneticisi",
  MANAGER: "Müdür",
  DIRECTOR: "Direktör",
};

export const approvalRoleOrder: ApprovalRole[] = [
  ApprovalRole.UNIT_MANAGER,
  ApprovalRole.MANAGER,
  ApprovalRole.DIRECTOR,
];

type ApprovalLineInput = {
  role: ApprovalRole;
  approverId: string;
  approverName: string;
};

type BuildApprovalChainParams = {
  requesterId: string;
  requesterRole: UserRole;
  unitManagerId?: string | null;
  unitManagerName?: string | null;
  managerApproverId?: string | null;
  managerApproverName?: string | null;
  directorApproverId?: string | null;
  directorApproverName?: string | null;
  approvalLines?: ApprovalLineInput[];
  skipUnitManager?: boolean;
};

type ApprovalFlowStep = {
  role: ApprovalRole;
  approverId: string;
  approverName: string;
  label: string;
  state: "tamamlandi" | "sirada" | "bekliyor";
};

type BuildApprovalProgressParams = BuildApprovalChainParams & {
  approvalLevelCurrent: number;
  approvalLevelRequired: number;
  status: "NEW" | "ON_APPROVAL" | "APPROVED" | "IN_PROGRESS" | "WAITING" | "RESOLVED" | "REJECTED" | "CLOSED";
  templateApprovalLevels?: number | null;
  templateApprovalRoles?: ApprovalRole[];
  templateSlug?: string | null;
};

export function buildApprovalChain(params: BuildApprovalChainParams) {
  const roleMap = new Map<ApprovalRole, ApprovalLineInput>();

  for (const line of params.approvalLines ?? []) {
    if (line.approverId !== params.requesterId) {
      roleMap.set(line.role, line);
    }
  }

  if (!params.skipUnitManager && params.unitManagerId && params.unitManagerId !== params.requesterId && !roleMap.has(ApprovalRole.UNIT_MANAGER)) {
    roleMap.set(ApprovalRole.UNIT_MANAGER, {
      role: ApprovalRole.UNIT_MANAGER,
      approverId: params.unitManagerId,
      approverName: params.unitManagerName ?? approvalRoleLabels[ApprovalRole.UNIT_MANAGER],
    });
  }

  if (params.managerApproverId && params.managerApproverId !== params.requesterId && !roleMap.has(ApprovalRole.MANAGER)) {
    roleMap.set(ApprovalRole.MANAGER, {
      role: ApprovalRole.MANAGER,
      approverId: params.managerApproverId,
      approverName: params.managerApproverName ?? approvalRoleLabels[ApprovalRole.MANAGER],
    });
  }

  if (params.directorApproverId && params.directorApproverId !== params.requesterId && !roleMap.has(ApprovalRole.DIRECTOR)) {
    roleMap.set(ApprovalRole.DIRECTOR, {
      role: ApprovalRole.DIRECTOR,
      approverId: params.directorApproverId,
      approverName: params.directorApproverName ?? approvalRoleLabels[ApprovalRole.DIRECTOR],
    });
  }

  const chain: Array<ApprovalLineInput & { label: string }> = [];
  const seen = new Set<string>();

  for (const role of approvalRoleOrder) {
    if (params.skipUnitManager && role === ApprovalRole.UNIT_MANAGER) {
      continue;
    }

    const line = roleMap.get(role);
    if (!line || seen.has(line.approverId)) {
      continue;
    }

    seen.add(line.approverId);
    chain.push({
      ...line,
      label: approvalRoleLabels[line.role],
    });
  }

  return chain;
}

export function resolveEffectiveApprovalChain(params: {
  availableChain: Array<ApprovalLineInput & { label: string }>;
  configuredRoles?: ApprovalRole[];
  approvalLevels?: number | null;
  templateSlug?: string | null;
}) {
  if (params.templateSlug === "izin-talebi") {
    return params.availableChain;
  }

  if (params.configuredRoles && params.configuredRoles.length > 0) {
    const roleOrderMap = new Map(params.configuredRoles.map((role, index) => [role, index]));

    return params.availableChain
      .filter((step) => roleOrderMap.has(step.role))
      .sort((left, right) => (roleOrderMap.get(left.role) ?? 0) - (roleOrderMap.get(right.role) ?? 0));
  }

  return params.availableChain.slice(0, Math.max(params.approvalLevels ?? 0, 0));
}

export function buildApprovalProgress(params: BuildApprovalProgressParams) {
  const isLeaveRequest = params.templateSlug === "leave-request";
  const skipUnitManager = isLeaveRequest && params.requesterRole === UserRole.UNIT_MANAGER;

  const fullChain = buildApprovalChain({
    requesterId: params.requesterId,
    requesterRole: params.requesterRole,
    unitManagerId: params.unitManagerId,
    unitManagerName: params.unitManagerName,
    managerApproverId: params.managerApproverId,
    managerApproverName: params.managerApproverName,
    directorApproverId: params.directorApproverId,
    directorApproverName: params.directorApproverName,
    approvalLines: params.approvalLines,
    skipUnitManager,
  });

  const chain =
    resolveEffectiveApprovalChain({
      availableChain: fullChain,
      configuredRoles: params.templateApprovalRoles,
      approvalLevels: params.templateApprovalLevels ?? params.approvalLevelRequired,
      templateSlug: params.templateSlug,
    });

  if (chain.length === 0) {
    return null;
  }

  const currentIndex =
    params.status === "ON_APPROVAL" && params.approvalLevelCurrent > 0
      ? params.approvalLevelCurrent - 1
      : -1;

  const completedCount =
    params.status === "ON_APPROVAL"
      ? Math.max(params.approvalLevelCurrent - 1, 0)
      : params.status === "REJECTED"
        ? Math.max(params.approvalLevelCurrent - 1, 0)
        : chain.length;

  const steps: ApprovalFlowStep[] = chain.map((step, index) => ({
    role: step.role,
    approverId: step.approverId,
    approverName: step.approverName,
    label: step.label,
    state:
      index < completedCount
        ? "tamamlandi"
        : index === currentIndex
          ? "sirada"
          : "bekliyor",
  }));

  const activeStep = currentIndex >= 0 ? chain[currentIndex] : null;

  const currentLabel =
    params.status === "REJECTED"
      ? "Onay süreci reddedildi"
      : params.status === "ON_APPROVAL" && activeStep
        ? `${activeStep.label}: ${activeStep.approverName}`
        : "Onay süreci tamamlandı";

  return {
    currentLabel,
    steps,
  };
}
