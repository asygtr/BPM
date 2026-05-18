import {
  Prisma,
  RequestClass,
  ServiceTargetMetric,
  ServiceTargetStatus,
  TicketEventVisibility,
  TicketPriority,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createUserNotifications } from "@/lib/user-notifications";

type ServiceTargetPolicyView = {
  id: string;
  metric: ServiceTargetMetric;
  targetMinutes: number;
  warningMinutes: number | null;
  unitId: string | null;
  issueTemplateId: number | null;
  requestClass: RequestClass | null;
  priority: TicketPriority | null;
  sortOrder: number;
  createdAt: Date;
};

type TicketServiceTargetContext = {
  ticketId: string;
  startedAt: Date;
  targetUnitId?: string | null;
  issueTemplateId?: number | null;
  requestClass: RequestClass;
  priority: TicketPriority;
};

export type ServiceTargetSummary = {
  hedefLabel: string;
  hedefTarihiLabel: string;
  durumLabel: string;
  durumTon: "normal" | "uyari" | "kritik" | "tamam";
  metricLabel: string;
};

type TicketServiceTargetView = {
  metric: ServiceTargetMetric;
  status: ServiceTargetStatus;
  targetMinutes: number;
  warningAt: Date | null;
  dueAt: Date;
  metAt: Date | null;
  breachedAt: Date | null;
  policy?: {
    pauseOnWaiting: boolean;
  } | null;
};

type ServiceTargetSyncState = {
  inFlight: Promise<void> | null;
  lastCompletedAt: number;
};

const SERVICE_TARGET_SYNC_INTERVAL_MS = 30_000;

const globalServiceTargetSyncState = globalThis as typeof globalThis & {
  __iticketServiceTargetSyncState?: ServiceTargetSyncState;
};

function getServiceTargetSyncState() {
  if (!globalServiceTargetSyncState.__iticketServiceTargetSyncState) {
    globalServiceTargetSyncState.__iticketServiceTargetSyncState = {
      inFlight: null,
      lastCompletedAt: 0,
    };
  }

  return globalServiceTargetSyncState.__iticketServiceTargetSyncState;
}

function addMinutes(base: Date, minutes: number) {
  return new Date(base.getTime() + minutes * 60 * 1000);
}

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  }).format(value);
}

function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes} dakika`;
  if (minutes % 1440 === 0) return `${minutes / 1440} gün`;
  if (minutes % 60 === 0) return `${minutes / 60} saat`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} saat`;
}

function getMetricLabel(metric: ServiceTargetMetric) {
  if (metric === ServiceTargetMetric.FIRST_RESPONSE) return "İlk müdahale";
  return "Tamamlama";
}

function getAlertEventKey(metric: ServiceTargetMetric, kind: "warning" | "breach") {
  return `service-target.${metric.toLowerCase()}.${kind}`;
}

function getPolicySpecificity(policy: ServiceTargetPolicyView) {
  return [
    policy.issueTemplateId ? 8 : 0,
    policy.unitId ? 4 : 0,
    policy.requestClass ? 2 : 0,
    policy.priority ? 1 : 0,
  ].reduce((sum, value) => sum + value, 0);
}

async function resolveServiceTargetPolicies(
  tx: Prisma.TransactionClient,
  context: Omit<TicketServiceTargetContext, "ticketId" | "startedAt">,
) {
  const policies = await tx.serviceTargetPolicy.findMany({
    where: {
      isActive: true,
      OR: [
        { unitId: null },
        ...(context.targetUnitId ? [{ unitId: context.targetUnitId }] : []),
      ],
      AND: [
        {
          OR: [
            { issueTemplateId: null },
            ...(context.issueTemplateId ? [{ issueTemplateId: context.issueTemplateId }] : []),
          ],
        },
        {
          OR: [{ requestClass: null }, { requestClass: context.requestClass }],
        },
        {
          OR: [{ priority: null }, { priority: context.priority }],
        },
      ],
    },
    select: {
      id: true,
      metric: true,
      targetMinutes: true,
      warningMinutes: true,
      unitId: true,
      issueTemplateId: true,
      requestClass: true,
      priority: true,
      sortOrder: true,
      createdAt: true,
    },
  });

  const bestPolicyByMetric = new Map<ServiceTargetMetric, ServiceTargetPolicyView>();
  const sortedPolicies = policies.sort((left, right) => {
    const specificityDelta = getPolicySpecificity(right) - getPolicySpecificity(left);
    if (specificityDelta !== 0) return specificityDelta;
    if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
    return left.createdAt.getTime() - right.createdAt.getTime();
  });

  for (const policy of sortedPolicies) {
    if (!bestPolicyByMetric.has(policy.metric)) {
      bestPolicyByMetric.set(policy.metric, policy);
    }
  }

  return Array.from(bestPolicyByMetric.values());
}

export async function createTicketServiceTargets(
  tx: Prisma.TransactionClient,
  context: TicketServiceTargetContext,
) {
  const policies = await resolveServiceTargetPolicies(tx, context);

  if (policies.length === 0) {
    return;
  }

  await tx.ticketServiceTarget.createMany({
    data: policies.map((policy) => {
      const dueAt = addMinutes(context.startedAt, policy.targetMinutes);
      const warningAt =
        policy.warningMinutes && policy.warningMinutes > 0 && policy.warningMinutes < policy.targetMinutes
          ? addMinutes(context.startedAt, policy.targetMinutes - policy.warningMinutes)
          : null;

      return {
        ticketId: context.ticketId,
        policyId: policy.id,
        metric: policy.metric,
        targetMinutes: policy.targetMinutes,
        warningAt,
        dueAt,
        startedAt: context.startedAt,
      };
    }),
    skipDuplicates: true,
  });
}

async function finishTicketServiceTarget(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    metric: ServiceTargetMetric;
    finishedAt?: Date;
  },
) {
  const finishedAt = params.finishedAt ?? new Date();
  const target = await tx.ticketServiceTarget.findUnique({
    where: {
      ticketId_metric: {
        ticketId: params.ticketId,
        metric: params.metric,
      },
    },
    select: {
      id: true,
      dueAt: true,
      status: true,
    },
  });

  if (!target || target.status === ServiceTargetStatus.MET || target.status === ServiceTargetStatus.CANCELLED) {
    return;
  }

  const isBreached = finishedAt > target.dueAt;
  await tx.ticketServiceTarget.update({
    where: { id: target.id },
    data: {
      status: isBreached ? ServiceTargetStatus.BREACHED : ServiceTargetStatus.MET,
      metAt: finishedAt,
      breachedAt: isBreached ? finishedAt : null,
    },
  });
}

export async function markTicketFirstResponseTarget(
  tx: Prisma.TransactionClient,
  ticketId: string,
  finishedAt?: Date,
) {
  await finishTicketServiceTarget(tx, {
    ticketId,
    metric: ServiceTargetMetric.FIRST_RESPONSE,
    finishedAt,
  });
}

export async function markTicketResolutionTarget(
  tx: Prisma.TransactionClient,
  ticketId: string,
  finishedAt?: Date,
) {
  await finishTicketServiceTarget(tx, {
    ticketId,
    metric: ServiceTargetMetric.RESOLUTION,
    finishedAt,
  });
}

export async function cancelTicketServiceTargets(tx: Prisma.TransactionClient, ticketId: string) {
  await tx.ticketServiceTarget.updateMany({
    where: {
      ticketId,
      status: {
        in: [ServiceTargetStatus.RUNNING, ServiceTargetStatus.PAUSED],
      },
    },
    data: {
      status: ServiceTargetStatus.CANCELLED,
    },
  });
}

export async function pauseTicketServiceTargets(tx: Prisma.TransactionClient, ticketId: string, pausedAt = new Date()) {
  const runningTargets = await tx.ticketServiceTarget.findMany({
    where: {
      ticketId,
      status: ServiceTargetStatus.RUNNING,
      policy: {
        pauseOnWaiting: true,
      },
    },
    select: {
      id: true,
    },
  });

  if (runningTargets.length === 0) {
    return;
  }

  await tx.ticketServiceTarget.updateMany({
    where: {
      id: {
        in: runningTargets.map((target) => target.id),
      },
    },
    data: {
      status: ServiceTargetStatus.PAUSED,
      pausedAt,
    },
  });
}

export async function resumeTicketServiceTargets(tx: Prisma.TransactionClient, ticketId: string, resumedAt = new Date()) {
  const pausedTargets = await tx.ticketServiceTarget.findMany({
    where: {
      ticketId,
      status: ServiceTargetStatus.PAUSED,
      pausedAt: {
        not: null,
      },
    },
    select: {
      id: true,
      dueAt: true,
      warningAt: true,
      pausedAt: true,
      totalPausedMinutes: true,
    },
  });

  for (const target of pausedTargets) {
    const pausedAt = target.pausedAt ?? resumedAt;
    const pausedMinutes = Math.max(0, Math.ceil((resumedAt.getTime() - pausedAt.getTime()) / 60000));

    await tx.ticketServiceTarget.update({
      where: { id: target.id },
      data: {
        status: ServiceTargetStatus.RUNNING,
        pausedAt: null,
        totalPausedMinutes: target.totalPausedMinutes + pausedMinutes,
        dueAt: addMinutes(target.dueAt, pausedMinutes),
        warningAt: target.warningAt ? addMinutes(target.warningAt, pausedMinutes) : null,
      },
    });
  }
}

export function getTicketServiceTargetSummaries(
  targets: TicketServiceTargetView[] | null | undefined,
  now = new Date(),
): ServiceTargetSummary[] {
  if (!targets?.length) {
    return [];
  }

  return targets
    .slice()
    .sort((left, right) => {
      if (left.metric !== right.metric) {
        return left.metric === ServiceTargetMetric.FIRST_RESPONSE ? -1 : 1;
      }

      return left.dueAt.getTime() - right.dueAt.getTime();
    })
    .map((target) => {
      if (target.status === ServiceTargetStatus.CANCELLED) {
        return {
          hedefLabel: formatMinutes(target.targetMinutes),
          hedefTarihiLabel: formatDate(target.dueAt),
          durumLabel: "İptal edildi",
          durumTon: "normal" as const,
          metricLabel: getMetricLabel(target.metric),
        };
      }

      if (target.status === ServiceTargetStatus.MET) {
        return {
          hedefLabel: formatMinutes(target.targetMinutes),
          hedefTarihiLabel: formatDate(target.dueAt),
          durumLabel: "Zamanında tamamlandı",
          durumTon: "tamam" as const,
          metricLabel: getMetricLabel(target.metric),
        };
      }

      if (target.status === ServiceTargetStatus.BREACHED || now > target.dueAt) {
        return {
          hedefLabel: formatMinutes(target.targetMinutes),
          hedefTarihiLabel: formatDate(target.dueAt),
          durumLabel: "Hedef süre aşıldı",
          durumTon: "kritik" as const,
          metricLabel: getMetricLabel(target.metric),
        };
      }

      if (target.status === ServiceTargetStatus.PAUSED) {
        return {
          hedefLabel: formatMinutes(target.targetMinutes),
          hedefTarihiLabel: formatDate(target.dueAt),
          durumLabel: "Beklemede, süre durdu",
          durumTon: "normal" as const,
          metricLabel: getMetricLabel(target.metric),
        };
      }

      if (target.warningAt && now >= target.warningAt) {
        return {
          hedefLabel: formatMinutes(target.targetMinutes),
          hedefTarihiLabel: formatDate(target.dueAt),
          durumLabel: "Süre sınırına yaklaştı",
          durumTon: "uyari" as const,
          metricLabel: getMetricLabel(target.metric),
        };
      }

      return {
        hedefLabel: formatMinutes(target.targetMinutes),
        hedefTarihiLabel: formatDate(target.dueAt),
        durumLabel: "Süre içinde",
        durumTon: "normal" as const,
        metricLabel: getMetricLabel(target.metric),
      };
    });
}

export function getPrimaryServiceTargetSummary(
  targets: TicketServiceTargetView[] | null | undefined,
  now = new Date(),
) {
  const summaries = getTicketServiceTargetSummaries(targets, now);
  return summaries.find((summary) => summary.metricLabel === "Tamamlama") ?? summaries[0] ?? null;
}

export async function syncServiceTargetAlerts(now = new Date()) {
  const syncState = getServiceTargetSyncState();

  if (syncState.inFlight) {
    return syncState.inFlight;
  }

  if (Date.now() - syncState.lastCompletedAt < SERVICE_TARGET_SYNC_INTERVAL_MS) {
    return;
  }

  syncState.inFlight = (async () => {
    const alertTargets = await prisma.ticketServiceTarget.findMany({
      where: {
        status: ServiceTargetStatus.RUNNING,
        OR: [
          {
            warningAt: {
              lte: now,
            },
          },
          {
            dueAt: {
              lt: now,
            },
          },
        ],
      },
      include: {
        ticket: {
          select: {
            id: true,
            ticketNo: true,
            title: true,
            customIssueText: true,
            requesterId: true,
            assigneeId: true,
            targetUnit: {
              select: {
                managerId: true,
              },
            },
          },
        },
      },
      orderBy: { dueAt: "asc" },
      take: 50,
    });

    for (const target of alertTargets) {
      const kind: "warning" | "breach" = target.dueAt < now ? "breach" : "warning";
      const eventKey = getAlertEventKey(target.metric, kind);
      const existingEvent = await prisma.ticketEvent.findFirst({
        where: {
          aggregateType: "TicketServiceTarget",
          aggregateId: target.id,
          eventKey,
        },
        select: {
          id: true,
        },
      });

      if (existingEvent) {
        continue;
      }

      await prisma.$transaction(async (tx) => {
        if (kind === "breach") {
          await tx.ticketServiceTarget.update({
            where: { id: target.id },
            data: {
              status: ServiceTargetStatus.BREACHED,
              breachedAt: now,
            },
          });
        }

        await tx.ticketEvent.create({
          data: {
            ticketId: target.ticketId,
            type: kind === "breach" ? "SERVICE_TARGET_BREACHED" : "SERVICE_TARGET_WARNING",
            eventKey,
            aggregateType: "TicketServiceTarget",
            aggregateId: target.id,
            decisionKey: kind === "breach" ? "service_target_breached" : "service_target_warning",
            note:
              kind === "breach"
                ? `${getMetricLabel(target.metric)} hedef süresi aşıldı.`
                : `${getMetricLabel(target.metric)} hedef süresi yaklaşıyor.`,
            visibility: TicketEventVisibility.INTERNAL,
            isSystem: true,
          },
        });

        const recipients = new Set(
          [target.ticket.assigneeId, target.ticket.requesterId, target.ticket.targetUnit?.managerId].filter(
            (value): value is string => Boolean(value),
          ),
        );

        await createUserNotifications(
          tx,
          Array.from(recipients).map((userId) => ({
            userId,
            ticketId: target.ticketId,
            title:
              kind === "breach"
                ? `${target.ticket.ticketNo} hedef süresi aşıldı`
                : `${target.ticket.ticketNo} hedef süresi yaklaşıyor`,
            description:
              kind === "breach"
                ? `${getMetricLabel(target.metric)} hedefi zamanında tamamlanmadı.`
                : `${getMetricLabel(target.metric)} hedefi için süre sınırına yaklaşılıyor.`,
            href: `/incoming-tickets?ticket=${target.ticketId}`,
          })),
        );
      });
    }
  })();

  try {
    await syncState.inFlight;
    syncState.lastCompletedAt = Date.now();
  } finally {
    syncState.inFlight = null;
  }
}
