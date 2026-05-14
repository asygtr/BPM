import { Prisma, TicketAssignmentMode, UserRole } from "@prisma/client";

export function isAdminRole(role: UserRole) {
  return role === UserRole.ADMIN;
}

export function isDirectorRole(role: UserRole) {
  return role === UserRole.DIRECTOR;
}

export function isManagerRole(role: UserRole) {
  return role === UserRole.MANAGER;
}

export function isUnitManagerRole(role: UserRole) {
  return role === UserRole.UNIT_MANAGER;
}

export function canAccessAdmin(role: UserRole) {
  return role === UserRole.ADMIN || role === UserRole.DIRECTOR || role === UserRole.UNIT_MANAGER || role === UserRole.MANAGER;
}

export function canCreateRequest(role: UserRole) {
  return role !== UserRole.ADMIN;
}

export function canViewIncomingTickets(role: UserRole) {
  return role !== UserRole.ADMIN;
}

export function canViewOutgoingTickets(role: UserRole) {
  return role !== UserRole.ADMIN;
}

export function canViewReports(role: UserRole) {
  return role !== UserRole.ADMIN;
}

export function canViewGateBoard(unitName?: string | null) {
  if (!unitName) {
    return false;
  }

  const normalized = unitName.toLocaleLowerCase("tr-TR");
  return normalized.includes("nizamiye");
}

export function canManageGlobalSettings(role: UserRole) {
  return role === UserRole.ADMIN;
}

export function canManageDepartmentSettings(role: UserRole) {
  return role === UserRole.ADMIN || role === UserRole.DIRECTOR || role === UserRole.UNIT_MANAGER || role === UserRole.MANAGER;
}

export function canCreateOrDeleteUsers(role: UserRole) {
  return role === UserRole.ADMIN;
}

export function canEditUsers(role: UserRole) {
  return role === UserRole.ADMIN;
}

export function canToggleUserActive(role: UserRole) {
  return role === UserRole.ADMIN;
}

export function canResetPasswords(role: UserRole) {
  return role === UserRole.ADMIN || role === UserRole.UNIT_MANAGER;
}

export function canCreateOrDeleteUnits(role: UserRole) {
  return role === UserRole.ADMIN;
}

export function canManageWorkflows(role: UserRole) {
  return role === UserRole.ADMIN || role === UserRole.UNIT_MANAGER;
}

export function canManageOperationTypes(role: UserRole) {
  return role === UserRole.ADMIN || role === UserRole.UNIT_MANAGER;
}

export function canManageServiceTargets(role: UserRole) {
  return role === UserRole.ADMIN || role === UserRole.DIRECTOR || role === UserRole.UNIT_MANAGER || role === UserRole.MANAGER;
}

export function canManageAppSettings(role: UserRole) {
  return role === UserRole.ADMIN;
}

export function canManageTicketUpdate(params: {
  actorRole: UserRole;
  actorId: string;
  commentAuthorId: string;
  assigneeId: string | null;
  requesterId: string;
  isInternal?: boolean;
}) {
  const { actorRole, actorId, commentAuthorId, assigneeId, requesterId, isInternal = false } = params;

  if (actorRole === UserRole.DIRECTOR) {
    return true;
  }

  if (assigneeId === actorId) {
    return true;
  }

  if (commentAuthorId === actorId) {
    return !isInternal || requesterId !== actorId;
  }

  return false;
}

export function getIncomingTicketWhere(params: {
  role: UserRole;
  actorId: string;
  managedUnitId?: string | null;
  actorUnitId?: string | null;
}): Prisma.TicketWhereInput {
  const { role, actorId, managedUnitId, actorUnitId } = params;

  if (role === UserRole.DIRECTOR) {
    return {};
  }

  if (role === UserRole.UNIT_MANAGER && managedUnitId) {
    return {
      OR: [
        {
          assigneeId: actorId,
        },
        {
          AND: [
            {
              requesterId: {
                not: actorId,
              },
            },
            {
              OR: [
                { requester: { is: { unitId: managedUnitId } } },
                { assignee: { is: { unitId: managedUnitId } } },
                { targetUnitId: managedUnitId },
              ],
            },
          ],
        },
      ],
    };
  }

  return {
    OR: [
      { assigneeId: actorId },
      ...(actorUnitId
        ? [{
            assignmentMode: TicketAssignmentMode.UNIT_QUEUE,
            assigneeId: null,
            targetUnitId: actorUnitId,
          } satisfies Prisma.TicketWhereInput]
        : []),
    ],
  };
}

export function getOutgoingTicketWhere(params: {
  role: UserRole;
  actorId: string;
  managedUnitId?: string | null;
}): Prisma.TicketWhereInput {
  void params.role;
  void params.managedUnitId;

  return {
    OR: [
      { originalRequesterId: params.actorId },
      {
        AND: [
          { originalRequesterId: null },
          { requesterId: params.actorId },
        ],
      },
    ],
  };
}

export function getReportScopeWhere(params: {
  role: UserRole;
  actorId: string;
  managedUnitId?: string | null;
}): Prisma.TicketWhereInput {
  const { role, actorId, managedUnitId } = params;

  if (role === UserRole.DIRECTOR) {
    return {};
  }

  if (role === UserRole.UNIT_MANAGER && managedUnitId) {
    return {
      OR: [
        { requesterId: actorId },
        { assigneeId: actorId },
        { requester: { is: { unitId: managedUnitId } } },
        { assignee: { is: { unitId: managedUnitId } } },
        { targetUnitId: managedUnitId },
      ],
    };
  }

  return {
    OR: [{ requesterId: actorId }, { assigneeId: actorId }],
  };
}
