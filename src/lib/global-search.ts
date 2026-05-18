import { Prisma, TicketAssignmentMode, TicketStatus, UserRole } from "@prisma/client";
import { timeAsync } from "@/lib/performance-monitor";
import { prisma } from "@/lib/prisma";

type SearchActor = {
  id: string;
  role: UserRole;
  unitId: string | null;
  managedUnitId: string | null;
};

type SearchCacheEntry = {
  expiresAt: number;
  promise: Promise<GlobalSearchResponse>;
};

const SEARCH_CACHE_TTL_MS = 10_000;
const SEARCH_CACHE_MAX_ENTRIES = 200;

const globalSearchCacheStore = globalThis as typeof globalThis & {
  __iticketGlobalSearchCache?: Map<string, SearchCacheEntry>;
};

function getSearchCache() {
  if (!globalSearchCacheStore.__iticketGlobalSearchCache) {
    globalSearchCacheStore.__iticketGlobalSearchCache = new Map();
  }

  return globalSearchCacheStore.__iticketGlobalSearchCache;
}

function buildSearchCacheKey(actor: SearchActor, query: string) {
  return [actor.id, actor.role, actor.unitId ?? "", actor.managedUnitId ?? "", query].join("|");
}

function pruneSearchCache(now: number) {
  const cache = getSearchCache();

  for (const [key, entry] of cache.entries()) {
    if (entry.expiresAt <= now) {
      cache.delete(key);
    }
  }

  if (cache.size <= SEARCH_CACHE_MAX_ENTRIES) {
    return;
  }

  const overflow = cache.size - SEARCH_CACHE_MAX_ENTRIES;
  const keys = cache.keys();
  for (let index = 0; index < overflow; index += 1) {
    const next = keys.next();
    if (next.done) {
      break;
    }
    cache.delete(next.value);
  }
}

export type GlobalSearchUserResult = {
  id: string;
  fullName: string;
  email: string;
  unitName: string | null;
  roleLabel: string;
  href: string | null;
};

export type GlobalSearchTicketResult = {
  id: string;
  title: string;
  ticketNo: string;
  description: string | null;
  requesterName: string;
  assigneeName: string | null;
  targetUnitName: string | null;
  issueTemplateTitle: string | null;
  statusLabel: string;
  href: string;
};

export type GlobalSearchResponse = {
  users: GlobalSearchUserResult[];
  tickets: GlobalSearchTicketResult[];
};

export type VisibleUserDetail = {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  unitName: string | null;
  supervisorName: string | null;
  managedUnitName: string | null;
  isActive: boolean;
  requestedTicketCount: number;
  assignedTicketCount: number;
  targetTicketCount: number;
  processStepCount: number;
  taskCount: number;
  createdAt: Date;
};

export type VisibleTicketDetail = {
  id: string;
  ticketNo: string;
  title: string;
  description: string | null;
  status: TicketStatus;
  priority: string;
  requesterName: string;
  assigneeName: string | null;
  targetUnitName: string | null;
  issueGroupName: string;
  issueTemplateTitle: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function normalizeQuery(query: string) {
  return query.trim().replace(/\s+/g, " ");
}

function tokenizeQuery(query: string) {
  return normalizeQuery(query)
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);
}

function getScopedUnitId(actor: SearchActor) {
  if (actor.role === UserRole.UNIT_MANAGER) {
    return actor.managedUnitId ?? actor.unitId;
  }

  if (actor.role === UserRole.MANAGER) {
    return actor.unitId;
  }

  return null;
}

function buildUserScopeWhere(actor: SearchActor): Prisma.UserWhereInput | null {
  if (actor.role === UserRole.ADMIN || actor.role === UserRole.DIRECTOR) {
    return {};
  }

  const scopedUnitId = getScopedUnitId(actor);

  if (actor.role === UserRole.UNIT_MANAGER || actor.role === UserRole.MANAGER) {
    return scopedUnitId ? { unitId: scopedUnitId } : { id: actor.id };
  }

  return { id: actor.id };
}

function buildTicketScopeWhere(actor: SearchActor): Prisma.TicketWhereInput | null {
  if (actor.role === UserRole.ADMIN) {
    return null;
  }

  if (actor.role === UserRole.DIRECTOR) {
    return {};
  }

  const scopedUnitId = getScopedUnitId(actor);

  if (actor.role === UserRole.UNIT_MANAGER && scopedUnitId) {
    return {
      OR: [
        { requesterId: actor.id },
        { originalRequesterId: actor.id },
        { assigneeId: actor.id },
        { requester: { is: { unitId: scopedUnitId } } },
        { assignee: { is: { unitId: scopedUnitId } } },
        { targetUnitId: scopedUnitId },
      ],
    };
  }

  if (actor.role === UserRole.MANAGER) {
    return {
      OR: [
        { requesterId: actor.id },
        { originalRequesterId: actor.id },
        { assigneeId: actor.id },
        ...(scopedUnitId
          ? [
              { targetUnitId: scopedUnitId } satisfies Prisma.TicketWhereInput,
              {
                assignmentMode: TicketAssignmentMode.UNIT_QUEUE,
                assigneeId: null,
                targetUnitId: scopedUnitId,
              } satisfies Prisma.TicketWhereInput,
            ]
          : []),
      ],
    };
  }

  return {
    OR: [
      { requesterId: actor.id },
      { originalRequesterId: actor.id },
      { assigneeId: actor.id },
    ],
  };
}

function buildUserSearchWhere(tokens: string[]): Prisma.UserWhereInput {
  return {
    AND: tokens.map((token) => ({
      OR: [
        { fullName: { contains: token, mode: "insensitive" } },
        { email: { contains: token, mode: "insensitive" } },
        { unit: { is: { name: { contains: token, mode: "insensitive" } } } },
      ],
    })),
  };
}

function buildTicketSearchWhere(tokens: string[]): Prisma.TicketWhereInput {
  return {
    AND: tokens.map((token) => ({
      OR: [
        { title: { contains: token, mode: "insensitive" } },
        { customIssueText: { contains: token, mode: "insensitive" } },
        { description: { contains: token, mode: "insensitive" } },
        { requester: { is: { fullName: { contains: token, mode: "insensitive" } } } },
        { requester: { is: { email: { contains: token, mode: "insensitive" } } } },
        { assignee: { is: { fullName: { contains: token, mode: "insensitive" } } } },
        { targetUnit: { is: { name: { contains: token, mode: "insensitive" } } } },
        { issueGroup: { is: { name: { contains: token, mode: "insensitive" } } } },
        { issueTemplate: { is: { title: { contains: token, mode: "insensitive" } } } },
      ],
    })),
  };
}

function getRoleLabel(role: UserRole) {
  if (role === UserRole.ADMIN) return "Sistem yöneticisi";
  if (role === UserRole.DIRECTOR) return "Direktör";
  if (role === UserRole.MANAGER) return "Müdür";
  if (role === UserRole.UNIT_MANAGER) return "Departman yöneticisi";
  return "Personel";
}

function getTicketStatusLabel(status: TicketStatus) {
  switch (status) {
    case TicketStatus.NEW:
      return "Yeni";
    case TicketStatus.ON_APPROVAL:
      return "Onay bekliyor";
    case TicketStatus.APPROVED:
      return "Onaylandı";
    case TicketStatus.IN_PROGRESS:
      return "İşlemde";
    case TicketStatus.WAITING:
      return "Beklemede";
    case TicketStatus.RESOLVED:
      return "Tamamlandı";
    case TicketStatus.REJECTED:
      return "Reddedildi";
    case TicketStatus.CLOSED:
      return "Kapandı";
    default:
      return status;
  }
}

export async function searchGlobal(actor: SearchActor, rawQuery: string): Promise<GlobalSearchResponse> {
  const query = normalizeQuery(rawQuery);
  const tokens = tokenizeQuery(query);

  if (tokens.length === 0) {
    return { users: [], tickets: [] };
  }

  const cache = getSearchCache();
  const now = Date.now();
  const cacheKey = buildSearchCacheKey(actor, query);

  pruneSearchCache(now);

  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.promise;
  }

  const userScopeWhere = buildUserScopeWhere(actor);
  const ticketScopeWhere = buildTicketScopeWhere(actor);

  const promise = timeAsync(
    "search.global.total",
    async () => {
      const [users, tickets] = await Promise.all([
        userScopeWhere === null
          ? Promise.resolve([])
          : timeAsync("search.global.users", () =>
              prisma.user.findMany({
                where: {
                  AND: [userScopeWhere, { isActive: true }, buildUserSearchWhere(tokens)],
                },
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  role: true,
                  unit: { select: { name: true } },
                },
                orderBy: [{ fullName: "asc" }],
                take: 6,
              })
            ),
        ticketScopeWhere === null
          ? Promise.resolve([])
          : timeAsync("search.global.tickets", () =>
              prisma.ticket.findMany({
                where: {
                  AND: [{ parentTicketId: null }, ticketScopeWhere, buildTicketSearchWhere(tokens)],
                },
                select: {
                  id: true,
                  ticketNo: true,
                  title: true,
                  customIssueText: true,
                  description: true,
                  status: true,
                  requesterId: true,
                  originalRequesterId: true,
                  assigneeId: true,
                  targetUnitId: true,
                  requester: { select: { fullName: true } },
                  assignee: { select: { fullName: true } },
                  targetUnit: { select: { name: true } },
                  issueTemplate: { select: { title: true } },
                },
                orderBy: [{ updatedAt: "desc" }],
                take: 8,
              })
            ),
      ]);

      return {
        users: users.map((user) => ({
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          unitName: user.unit?.name ?? null,
          roleLabel: getRoleLabel(user.role),
          href: `/search/users/${user.id}`,
        })),
        tickets: tickets.map((ticket) => ({
          id: ticket.id,
          title: ticket.customIssueText?.trim() || ticket.title,
          ticketNo: ticket.ticketNo,
          description: ticket.description ?? null,
          requesterName: ticket.requester.fullName,
          assigneeName: ticket.assignee?.fullName ?? null,
          targetUnitName: ticket.targetUnit?.name ?? null,
          issueTemplateTitle: ticket.issueTemplate?.title ?? null,
          statusLabel: getTicketStatusLabel(ticket.status),
          href: `/search/tickets/${ticket.id}`,
        })),
      };
    },
    { role: actor.role, tokenCount: tokens.length }
  );

  cache.set(cacheKey, {
    expiresAt: now + SEARCH_CACHE_TTL_MS,
    promise,
  });

  try {
    return await promise;
  } catch (error) {
    cache.delete(cacheKey);
    throw error;
  }
}

export async function getVisibleUserById(actor: SearchActor, userId: string) {
  const userScopeWhere = buildUserScopeWhere(actor);

  if (userScopeWhere === null) {
    return null;
  }

  return prisma.user.findFirst({
    where: {
      AND: [userScopeWhere, { id: userId }],
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      unit: { select: { name: true } },
      supervisor: { select: { fullName: true } },
      managedUnit: { select: { name: true } },
      _count: {
        select: {
          requestedTickets: true,
          assignedTickets: true,
          targetTickets: true,
          processSteps: true,
          tasks: true,
        },
      },
    },
  });
}

export async function getVisibleTicketById(actor: SearchActor, ticketId: string) {
  const ticketScopeWhere = buildTicketScopeWhere(actor);

  if (ticketScopeWhere === null) {
    return null;
  }

  return prisma.ticket.findFirst({
    where: {
      AND: [{ id: ticketId }, { parentTicketId: null }, ticketScopeWhere],
    },
    select: {
      id: true,
      ticketNo: true,
      title: true,
      customIssueText: true,
      description: true,
      status: true,
      priority: true,
      createdAt: true,
      updatedAt: true,
      requester: { select: { fullName: true } },
      assignee: { select: { fullName: true } },
      targetUnit: { select: { name: true } },
      issueGroup: { select: { name: true } },
      issueTemplate: { select: { title: true } },
    },
  });
}
