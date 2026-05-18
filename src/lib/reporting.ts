import { MaterialCategory, Prisma, RequestClass, ServiceTargetStatus, TicketPriority, TicketStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getReportScopeWhere, isUnitManagerRole } from "@/lib/permissions";
import { defaultReportColumnKeys, parseSelectedReportColumns, reportColumnDefinitions, type ReportColumnKey } from "@/lib/report-columns";

export type ReportFilterValues = {
  assigneeId: string;
  requesterId: string;
  targetUnitId: string;
  status: string;
  priority: string;
  requestClass: string;
  issueGroupId: string;
  materialName: string;
  materialCategory: string;
  search: string;
  hasMaterials: boolean;
  onlyOpen: boolean;
  onlyUrgent: boolean;
  reopenedOnly: boolean;
  dateMode: "created" | "resolved" | "updated";
  dateFrom: string;
  dateTo: string;
  preset: string;
};

export type ReportOptions = {
  assignees: { id: string; fullName: string }[];
  requesters: { id: string; fullName: string }[];
  units: { id: string; name: string }[];
  issueGroups: { id: number; name: string }[];
};

export type ReportMetric = {
  label: string;
  value: string;
  hint: string;
};

export type DistributionRow = {
  label: string;
  count: number;
  percent: number;
};

export type TrendPoint = {
  label: string;
  opened: number;
  resolved: number;
};

export type AssigneePerformanceRow = {
  assigneeName: string;
  active: number;
  resolved: number;
  urgent: number;
  reopened: number;
  avgHours: number;
};

export type UnitLoadRow = {
  unitName: string;
  total: number;
  open: number;
  resolved: number;
};

export type RecentResolutionRow = {
  ticketNo: string;
  title: string;
  unitName: string;
  resolvedAt: string;
};

export type DrilldownRow = {
  id: string;
  ticketNo: string;
  title: string;
  requesterName: string;
  assigneeName: string;
  unitName: string;
  issueGroupName: string;
  statusLabel: string;
  priorityLabel: string;
  requestClassLabel: string;
  materialSummary: string;
  consumableSummary: string;
  createdAt: string;
  resolvedAt: string;
  serviceTargetStatus?: string;
  href: string;
};

export type ReportExportRow = {
  ticketNo: string;
  title: string;
  requester: string;
  assignee: string;
  unit: string;
  issueGroup: string;
  requestClass: string;
  status: string;
  priority: string;
  materialSummary: string;
  consumableSummary: string;
  serviceTargetStatus: string;
  createdAt: string;
  resolvedAt: string;
};

export { defaultReportColumnKeys, parseSelectedReportColumns, reportColumnDefinitions, type ReportColumnKey };

export type ReportsData = {
  metrics: ReportMetric[];
  statusDistribution: DistributionRow[];
  priorityDistribution: DistributionRow[];
  trend: TrendPoint[];
  assigneePerformance: AssigneePerformanceRow[];
  unitLoad: UnitLoadRow[];
  recentResolutions: RecentResolutionRow[];
  drilldown: DrilldownRow[];
};

export type ReportActorScope = {
  role: UserRole;
  actorId: string;
  managedUnitId?: string | null;
};

type ReportTicket = Prisma.TicketGetPayload<{
  include: {
    assignee: { select: { id: true; fullName: true } };
    requester: { select: { id: true; fullName: true; unit: { select: { id: true; name: true } } } };
    targetUnit: { select: { id: true; name: true } };
    issueGroup: { select: { id: true; name: true } };
    issueTemplate: { select: { id: true; title: true; requestClass: true } };
    events: { select: { type: true; createdAt: true } };
    serviceTargets: { select: { status: true; dueAt: true } };
    materials: { select: { name: true; category: true; quantity: true; unit: true } };
  };
}>;

export const defaultReportFilters: ReportFilterValues = {
  assigneeId: "",
  requesterId: "",
  targetUnitId: "",
  status: "",
  priority: "",
  requestClass: "",
  issueGroupId: "",
  materialName: "",
  materialCategory: "",
  search: "",
  hasMaterials: false,
  onlyOpen: false,
  onlyUrgent: false,
  reopenedOnly: false,
  dateMode: "created",
  dateFrom: "",
  dateTo: "",
  preset: "",
};

export function parseReportFilters(params: Record<string, string | string[] | undefined>): ReportFilterValues {
  const read = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] ?? "" : value ?? "";
  };

  const preset = read("preset");
  const filters: ReportFilterValues = {
    assigneeId: read("assigneeId"),
    requesterId: read("requesterId"),
    targetUnitId: read("targetUnitId"),
    status: read("status"),
    priority: read("priority"),
    requestClass: read("requestClass"),
    issueGroupId: read("issueGroupId"),
    materialName: read("materialName"),
    materialCategory: read("materialCategory"),
    search: read("search"),
    hasMaterials: read("hasMaterials") === "true",
    onlyOpen: read("onlyOpen") === "true",
    onlyUrgent: read("onlyUrgent") === "true",
    reopenedOnly: read("reopenedOnly") === "true",
    dateMode: read("dateMode") === "resolved" || read("dateMode") === "updated" ? (read("dateMode") as "resolved" | "updated") : "created",
    dateFrom: read("dateFrom"),
    dateTo: read("dateTo"),
    preset,
  };

  if (!preset) {
    return filters;
  }

  const today = new Date();
  const todayText = toDateInput(today);
  const weekStart = new Date(today);
  weekStart.setDate(today.getDate() - 6);
  const weekStartText = toDateInput(weekStart);

  if (preset === "today") {
    return { ...filters, dateFrom: todayText, dateTo: todayText };
  }

  if (preset === "week") {
    return { ...filters, dateFrom: weekStartText, dateTo: todayText };
  }

  if (preset === "open") {
    return { ...filters, onlyOpen: true };
  }

  if (preset === "urgent") {
    return { ...filters, onlyUrgent: true };
  }

  if (preset === "reopened") {
    return { ...filters, reopenedOnly: true };
  }

  return filters;
}

export async function getReportOptions(actor: ReportActorScope) {
  if (isUnitManagerRole(actor.role) && actor.managedUnitId) {
    const [assignees, requesters, units, issueGroups] = await Promise.all([
      prisma.user.findMany({
        where: { isActive: true, unitId: actor.managedUnitId },
        select: { id: true, fullName: true },
        orderBy: { fullName: "asc" },
      }),
      prisma.user.findMany({
        where: { isActive: true, unitId: actor.managedUnitId },
        select: { id: true, fullName: true },
        orderBy: { fullName: "asc" },
      }),
      prisma.unit.findMany({
        where: { id: actor.managedUnitId },
        select: { id: true, name: true },
      }),
      prisma.issueGroup.findMany({
        select: { id: true, name: true },
        orderBy: { id: "asc" },
      }),
    ]);

    return { assignees, requesters, units, issueGroups } satisfies ReportOptions;
  }

  if (actor.role === UserRole.USER) {
    return {
      assignees: [],
      requesters: [],
      units: [],
      issueGroups: await prisma.issueGroup.findMany({
        select: { id: true, name: true },
        orderBy: { id: "asc" },
      }),
    } satisfies ReportOptions;
  }

  const [assignees, requesters, units, issueGroups] = await Promise.all([
    prisma.user.findMany({
      where: {
        isActive: true,
        OR: [{ role: UserRole.DIRECTOR }, { role: UserRole.MANAGER }, { role: UserRole.UNIT_MANAGER }],
      },
      select: { id: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, fullName: true },
      orderBy: { fullName: "asc" },
      take: 300,
    }),
    prisma.unit.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.issueGroup.findMany({
      select: { id: true, name: true },
      orderBy: { id: "asc" },
    }),
  ]);

  return {
    assignees,
    requesters,
    units,
    issueGroups,
  } satisfies ReportOptions;
}

export async function getReportsData() {
  throw new Error("Use scoped getReportsData overload");
}

export async function getScopedReportsData(filters: ReportFilterValues, actor: ReportActorScope) {
  const where = {
    AND: [buildReportWhere(filters), getReportScopeWhere(actor)],
  } satisfies Prisma.TicketWhereInput;
  const tickets = await prisma.ticket.findMany({
    where,
    include: {
      assignee: { select: { id: true, fullName: true } },
      requester: {
        select: {
          id: true,
          fullName: true,
          unit: { select: { id: true, name: true } },
        },
      },
      targetUnit: { select: { id: true, name: true } },
      issueGroup: { select: { id: true, name: true } },
      issueTemplate: { select: { id: true, title: true, requestClass: true } },
      events: { select: { type: true, createdAt: true } },
      serviceTargets: { select: { status: true, dueAt: true } },
      materials: { select: { name: true, category: true, quantity: true, unit: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 800,
  });

  return buildReportsData(tickets);
}

export async function getReportExportRows() {
  throw new Error("Use scoped getReportExportRows overload");
}

export async function getScopedReportExportRows(filters: ReportFilterValues, actor: ReportActorScope) {
  const where = {
    AND: [buildReportWhere(filters), getReportScopeWhere(actor)],
  } satisfies Prisma.TicketWhereInput;
  const tickets = await prisma.ticket.findMany({
    where,
    include: {
      assignee: { select: { fullName: true } },
      requester: { select: { fullName: true } },
      targetUnit: { select: { name: true } },
      issueGroup: { select: { name: true } },
      issueTemplate: { select: { requestClass: true } },
      serviceTargets: { select: { status: true, dueAt: true } },
      materials: { select: { name: true, category: true, quantity: true, unit: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 2000,
  });

  return tickets.map((ticket): ReportExportRow => ({
    ticketNo: ticket.ticketNo,
    title: ticket.customIssueText || ticket.title,
    requester: ticket.requester.fullName,
    assignee: ticket.assignee?.fullName ?? "-",
    unit: ticket.targetUnit?.name ?? "-",
    issueGroup: ticket.issueGroup.name,
    requestClass: requestClassLabel(ticket.issueTemplate?.requestClass ?? null),
    status: statusLabel(ticket.status),
    priority: priorityLabel(ticket.priority),
    materialSummary: formatMaterialSummary(ticket.materials),
    consumableSummary: formatMaterialSummary(ticket.materials.filter((material) => material.category === MaterialCategory.CONSUMABLE)),
    createdAt: formatDateTime(ticket.createdAt),
    resolvedAt: ticket.resolvedAt ? formatDateTime(ticket.resolvedAt) : "-",
    serviceTargetStatus: summarizeServiceTargetStatus(ticket.serviceTargets) ?? "-",
  }));
}

function buildReportWhere(filters: ReportFilterValues): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = {};

  if (filters.assigneeId) where.assigneeId = filters.assigneeId;
  if (filters.requesterId) where.requesterId = filters.requesterId;
  if (filters.targetUnitId) where.targetUnitId = filters.targetUnitId;
  if (filters.status && isTicketStatus(filters.status)) where.status = filters.status;
  if (filters.priority && isTicketPriority(filters.priority)) where.priority = filters.priority;
  if (filters.requestClass && isRequestClass(filters.requestClass)) {
    where.issueTemplate = {
      is: {
        requestClass: filters.requestClass,
      },
    };
  }
  if (filters.issueGroupId) where.issueGroupId = Number(filters.issueGroupId);
  if (filters.hasMaterials) {
    where.materials = {
      some: {},
    };
  }
  if (filters.materialName.trim() || (filters.materialCategory && isMaterialCategory(filters.materialCategory))) {
    where.materials = {
      some: {
        ...(filters.materialName.trim()
          ? { name: { contains: filters.materialName.trim(), mode: "insensitive" } }
          : {}),
        ...(filters.materialCategory && isMaterialCategory(filters.materialCategory)
          ? { category: filters.materialCategory }
          : {}),
      },
    };
  }
  if (filters.onlyOpen) where.status = { notIn: [TicketStatus.CLOSED, TicketStatus.REJECTED] };
  if (filters.onlyUrgent) where.priority = TicketPriority.URGENT;
  if (filters.reopenedOnly) {
    where.events = {
      some: {
        type: "TICKET_REOPENED",
      },
    };
  }
  if (filters.search.trim()) {
    const query = filters.search.trim();
    where.OR = [
      { ticketNo: { contains: query, mode: "insensitive" } },
      { title: { contains: query, mode: "insensitive" } },
      { customIssueText: { contains: query, mode: "insensitive" } },
      { description: { contains: query, mode: "insensitive" } },
      { requester: { fullName: { contains: query, mode: "insensitive" } } },
      { assignee: { fullName: { contains: query, mode: "insensitive" } } },
    ];
  }

  const range = buildDateRange(filters.dateFrom, filters.dateTo);
  if (range) {
    if (filters.dateMode === "resolved") {
      where.resolvedAt = range;
    } else if (filters.dateMode === "updated") {
      where.updatedAt = range;
    } else {
      where.createdAt = range;
    }
  }

  return where;
}

function buildReportsData(tickets: ReportTicket[]): ReportsData {
  const totalTickets = tickets.length;
  const openTickets = tickets.filter((ticket) => !isClosedLikeStatus(ticket.status));
  const urgentTickets = tickets.filter((ticket) => ticket.priority === TicketPriority.URGENT);
  const resolvedTickets = tickets.filter((ticket) => ticket.resolvedAt);
  const reopenedTickets = tickets.filter((ticket) => ticket.events.some((event) => event.type === "TICKET_REOPENED"));
  const ticketsWithMaterials = tickets.filter((ticket) => ticket.materials.length > 0);
  const consumableEntries = tickets.flatMap((ticket) => ticket.materials.filter((material) => material.category === MaterialCategory.CONSUMABLE));
  const equipmentEntries = tickets.flatMap((ticket) => ticket.materials.filter((material) => material.category === MaterialCategory.EQUIPMENT));
  const ticketsWithTargets = tickets.filter((ticket) => ticket.serviceTargets.length > 0);
  const targetCompliantTickets = ticketsWithTargets.filter((ticket) =>
    ticket.serviceTargets.every((target) => target.status === ServiceTargetStatus.MET || target.status === ServiceTargetStatus.CANCELLED),
  );
  const breachedTargetTickets = ticketsWithTargets.filter((ticket) =>
    ticket.serviceTargets.some((target) => target.status === ServiceTargetStatus.BREACHED || isOpenTargetBreached(target)),
  );
  const avgResolutionHours = resolvedTickets.length
    ? Math.round(
        resolvedTickets.reduce((sum, ticket) => sum + ((ticket.resolvedAt?.getTime() ?? ticket.createdAt.getTime()) - ticket.createdAt.getTime()) / 3600000, 0) /
          resolvedTickets.length
      )
    : 0;

  const statusDistribution = buildDistribution(
    Object.values(TicketStatus).map((status) => ({
      label: statusLabel(status),
      count: tickets.filter((ticket) => ticket.status === status).length,
    })),
    totalTickets
  );

  const priorityDistribution = buildDistribution(
    Object.values(TicketPriority).map((priority) => ({
      label: priorityLabel(priority),
      count: tickets.filter((ticket) => ticket.priority === priority).length,
    })),
    totalTickets
  );

  const trend = buildTrend(tickets);
  const assigneePerformance = buildAssigneePerformance(tickets);
  const unitLoad = buildUnitLoad(tickets);
  const recentResolutions = tickets
    .filter((ticket) => ticket.resolvedAt)
    .sort((a, b) => (b.resolvedAt?.getTime() ?? 0) - (a.resolvedAt?.getTime() ?? 0))
    .slice(0, 8)
    .map((ticket) => ({
      ticketNo: ticket.ticketNo,
      title: ticket.customIssueText || ticket.title,
      unitName: ticket.targetUnit?.name ?? ticket.requester.unit?.name ?? "Atanmamış",
      resolvedAt: formatDateTime(ticket.resolvedAt!),
    }));

  const drilldown = tickets.slice(0, 40).map((ticket) => ({
    id: ticket.id,
    ticketNo: ticket.ticketNo,
    title: ticket.customIssueText || ticket.title,
    requesterName: ticket.requester.fullName,
    assigneeName: ticket.assignee?.fullName ?? "Atanmadı",
    unitName: ticket.targetUnit?.name ?? ticket.requester.unit?.name ?? "Atanmamış",
    issueGroupName: ticket.issueGroup.name,
    statusLabel: statusLabel(ticket.status),
    priorityLabel: priorityLabel(ticket.priority),
    requestClassLabel: requestClassLabel(ticket.issueTemplate?.requestClass ?? null),
    createdAt: formatDateTime(ticket.createdAt),
    resolvedAt: ticket.resolvedAt ? formatDateTime(ticket.resolvedAt) : "-",
    serviceTargetStatus: summarizeServiceTargetStatus(ticket.serviceTargets),
    materialSummary: formatMaterialSummary(ticket.materials),
    consumableSummary: formatMaterialSummary(ticket.materials.filter((material) => material.category === MaterialCategory.CONSUMABLE)),
    href: `/incoming-tickets?ticket=${ticket.id}`,
  }));

  return {
    metrics: [
      { label: "Toplam kayıt", value: String(totalTickets), hint: "Filtreye uyan tüm talepler" },
      { label: "Açık kayıt", value: String(openTickets.length), hint: "Kapanmamış iş yükü" },
      { label: "Acil kayıt", value: String(urgentTickets.length), hint: "Önceliği yüksek kayıtlar" },
      { label: "Malzemeli kayıt", value: String(ticketsWithMaterials.length), hint: "Malzeme veya ekipman girilmiş talepler" },
      { label: "Sarf satırı", value: String(consumableEntries.length), hint: "Kaydedilmiş sarf malzemesi satırları" },
      { label: "Ekipman satırı", value: String(equipmentEntries.length), hint: "Kaydedilmiş ekipman kullanım satırları" },
      { label: "Yeniden açılan", value: String(reopenedTickets.length), hint: "Takip gerektiren kayıtlar" },
      { label: "Ort. çözüm süresi", value: `${avgResolutionHours} sa`, hint: "Çözülen kayıt ortalaması" },
      {
        label: "Hedef uyumu",
        value: ticketsWithTargets.length ? `%${Math.round((targetCompliantTickets.length / ticketsWithTargets.length) * 100)}` : "-",
        hint: "Hizmet hedefi tanımlı kayıtlar içinde zamanında tamamlananlar",
      },
      { label: "Geciken hedef", value: String(breachedTargetTickets.length), hint: "Hedef süresi aşılmış kayıtlar" },
    ],
    statusDistribution,
    priorityDistribution,
    trend,
    assigneePerformance,
    unitLoad,
    recentResolutions,
    drilldown,
  };
}

function isOpenTargetBreached(target: { status: ServiceTargetStatus; dueAt: Date }) {
  return (
    target.status === ServiceTargetStatus.RUNNING &&
    target.dueAt.getTime() < Date.now()
  );
}

function summarizeServiceTargetStatus(targets: Array<{ status: ServiceTargetStatus; dueAt: Date }>) {
  if (targets.length === 0) return "-";
  if (targets.some((target) => target.status === ServiceTargetStatus.BREACHED || isOpenTargetBreached(target))) {
    return "Hedef aşıldı";
  }
  if (targets.every((target) => target.status === ServiceTargetStatus.MET || target.status === ServiceTargetStatus.CANCELLED)) {
    return "Hedef içinde";
  }
  if (targets.some((target) => target.status === ServiceTargetStatus.PAUSED)) {
    return "Beklemede";
  }
  return "Süre içinde";
}

function buildTrend(tickets: ReportTicket[]) {
  const days = 14;
  const labels = new Map<string, TrendPoint>();
  const now = new Date();

  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(now.getDate() - i);
    const key = toDateInput(date);
    labels.set(key, {
      label: new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "2-digit" }).format(date),
      opened: 0,
      resolved: 0,
    });
  }

  for (const ticket of tickets) {
    const createdKey = toDateInput(ticket.createdAt);
    const created = labels.get(createdKey);
    if (created) created.opened += 1;

    if (ticket.resolvedAt) {
      const resolvedKey = toDateInput(ticket.resolvedAt);
      const resolved = labels.get(resolvedKey);
      if (resolved) resolved.resolved += 1;
    }
  }

  return Array.from(labels.values());
}

function buildAssigneePerformance(tickets: ReportTicket[]) {
  const map = new Map<string, AssigneePerformanceRow & { resolutionSum: number; resolutionCount: number }>();

  for (const ticket of tickets) {
    const key = ticket.assignee?.id ?? "unassigned";
    const name = ticket.assignee?.fullName ?? "Atanmamış";
    const current = map.get(key) ?? {
      assigneeName: name,
      active: 0,
      resolved: 0,
      urgent: 0,
      reopened: 0,
      avgHours: 0,
      resolutionSum: 0,
      resolutionCount: 0,
    };

    if (!isClosedLikeStatus(ticket.status)) current.active += 1;
    if (ticket.status === TicketStatus.RESOLVED || ticket.status === TicketStatus.CLOSED) current.resolved += 1;
    if (ticket.priority === TicketPriority.URGENT) current.urgent += 1;
    if (ticket.events.some((event) => event.type === "TICKET_REOPENED")) current.reopened += 1;
    if (ticket.resolvedAt) {
      current.resolutionSum += (ticket.resolvedAt.getTime() - ticket.createdAt.getTime()) / 3600000;
      current.resolutionCount += 1;
    }

    map.set(key, current);
  }

  return Array.from(map.values())
    .map((row) => ({
      assigneeName: row.assigneeName,
      active: row.active,
      resolved: row.resolved,
      urgent: row.urgent,
      reopened: row.reopened,
      avgHours: row.resolutionCount ? Math.round(row.resolutionSum / row.resolutionCount) : 0,
    }))
    .sort((a, b) => b.active - a.active || b.resolved - a.resolved)
    .slice(0, 12);
}

function buildUnitLoad(tickets: ReportTicket[]) {
  const map = new Map<string, UnitLoadRow>();

  for (const ticket of tickets) {
    const unitName = ticket.targetUnit?.name ?? ticket.requester.unit?.name ?? "Atanmamış";
    const current = map.get(unitName) ?? { unitName, total: 0, open: 0, resolved: 0 };
    current.total += 1;
    if (!isClosedLikeStatus(ticket.status)) current.open += 1;
    if (ticket.status === TicketStatus.RESOLVED || ticket.status === TicketStatus.CLOSED) current.resolved += 1;
    map.set(unitName, current);
  }

  return Array.from(map.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);
}

function buildDistribution(rows: { label: string; count: number }[], total: number) {
  return rows
    .filter((row) => row.count > 0)
    .map((row) => ({
      ...row,
      percent: total > 0 ? Math.round((row.count / total) * 100) : 0,
    }));
}

function formatMaterialSummary(
  materials: Array<{ name: string; quantity: Prisma.Decimal; unit: string }>
) {
  if (materials.length === 0) return "-";

  return materials
    .map((material) => `${material.name} (${material.quantity.toString()} ${material.unit})`)
    .join(", ");
}

function buildDateRange(dateFrom: string, dateTo: string) {
  if (!dateFrom && !dateTo) return null;

  const range: Prisma.DateTimeFilter = {};

  if (dateFrom) {
    const start = new Date(`${dateFrom}T00:00:00`);
    range.gte = start;
  }

  if (dateTo) {
    const end = new Date(`${dateTo}T23:59:59.999`);
    range.lte = end;
  }

  return range;
}

export function statusLabel(status: TicketStatus | string) {
  const labels: Record<string, string> = {
    NEW: "Yeni",
    ON_APPROVAL: "Onay bekliyor",
    APPROVED: "Yönlendirildi",
    IN_PROGRESS: "İşlemde",
    WAITING: "Beklemede",
    RESOLVED: "Tamamlandı",
    REJECTED: "Reddedildi",
    CLOSED: "Kapandı",
  };

  return labels[String(status)] ?? String(status);
}

export function priorityLabel(priority: TicketPriority | string) {
  const labels: Record<string, string> = {
    LOW: "Düşük",
    MEDIUM: "Orta",
    HIGH: "Yüksek",
    URGENT: "Acil",
  };

  return labels[String(priority)] ?? String(priority);
}

export function requestClassLabel(value: string | null) {
  const labels: Record<string, string> = {
    INCIDENT: "Arıza",
    REQUEST: "İstek",
    TASK: "Görev",
  };

  return value ? labels[value] ?? value : "-";
}

export function formatDateTime(value: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}

function toDateInput(value: Date) {
  return value.toISOString().slice(0, 10);
}

function isTicketStatus(value: string): value is TicketStatus {
  return Object.values(TicketStatus).includes(value as TicketStatus);
}

function isTicketPriority(value: string): value is TicketPriority {
  return Object.values(TicketPriority).includes(value as TicketPriority);
}

function isRequestClass(value: string): value is RequestClass {
  return Object.values(RequestClass).includes(value as RequestClass);
}

function isMaterialCategory(value: string): value is MaterialCategory {
  return Object.values(MaterialCategory).includes(value as MaterialCategory);
}

function isClosedLikeStatus(status: TicketStatus) {
  return status === TicketStatus.CLOSED || status === TicketStatus.REJECTED;
}
