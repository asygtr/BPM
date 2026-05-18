import { ServiceTargetStatus, TicketAssignmentMode, TicketPriority, TicketStatus, TicketEventVisibility, UserRole, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AdminQueuePanel, UnitManagerQueuePanel } from "@/components/tickets/admin-queue-panel";
import { SignInPanel } from "@/components/auth/sign-in-panel";
import { getCurrentUser } from "@/lib/auth";
import Link from "next/link";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { MotionGroup, MotionItem, MotionPage, MotionSection } from "@/components/motion-system";
import { canManageTicketUpdate, isDirectorRole, isUnitManagerRole } from "@/lib/permissions";
import { timeAsync } from "@/lib/performance-monitor";
import { WorkspaceOverview } from "@/components/dashboard/workspace-overview";
import { Button } from "@/components/ui/button";
import { PageHeader, PageShell, SectionCard } from "@/components/ui/page-shell";
import { TicketStatusBadge } from "@/components/tickets/ticket-badges";

export const dynamic = "force-dynamic";
type QueueFilter = "ALL" | "APPROVED" | "IN_PROGRESS" | "WAITING" | "CLOSED" | "URGENT";

type TicketQueueRecord = Prisma.TicketGetPayload<{
  include: {
    requester: true;
    device: true;
    issueGroup: true;
    issueTemplate: true;
    comments: {
      include: {
        author: {
          select: {
            fullName: true;
          };
        };
      };
    };
    events: {
      include: {
        actor: {
          select: {
            fullName: true;
          };
        };
      };
    };
  };
}>;

function formatRelativeDate(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  const requestedQueueFilter = Array.isArray(params.queue) ? params.queue[0] : params.queue;
  const selectedTicketId = Array.isArray(params.ticket) ? params.ticket[0] : params.ticket ?? null;
  const authError = Array.isArray(params.error) ? params.error[0] : params.error ?? null;
  const queueFilter: QueueFilter =
    requestedQueueFilter === "APPROVED" ||
    requestedQueueFilter === "IN_PROGRESS" ||
    requestedQueueFilter === "WAITING" ||
    requestedQueueFilter === "CLOSED" ||
    requestedQueueFilter === "URGENT"
      ? requestedQueueFilter
      : "ALL";

  const currentUser = await timeAsync("home.get-current-user", () => getCurrentUser());

  if (!currentUser) {
    return (
      <SignInPanel
        authError={authError}
      />
    );
  }

  if (currentUser.role === UserRole.ADMIN) {
    return (
      <MotionPage>
        <PageShell size="default">
          <PageHeader
            eyebrow="Sistem yönetimi"
            title="Yönetim merkezi"
            description="Bu hesap yalnızca sistem ayarları, kullanıcı yönetimi ve akış tanımları için kullanılır. Talep içeriği bu rolde görüntülenmez."
            actions={
              <Button asChild>
                <a href="/admin">Yönetim alanına geç</a>
              </Button>
            }
          />
        </PageShell>
      </MotionPage>
    );
  }

  const data = await timeAsync("home.get-data", () => getHomeData(currentUser.id, currentUser.role), {
    role: currentUser.role,
  });
  const isUnitManager = isUnitManagerRole(currentUser.role);
  const isOperationsUser = isDirectorRole(currentUser.role);
  const isManager = currentUser.role === UserRole.MANAGER;
  const openMyTickets = isUnitManager ? data.summary.managerAssignedOpen : data.summary.openMyTickets;
  const waitingApprovalCount = isOperationsUser
    ? data.summary.adminWaitingWork
    : isUnitManager
      ? data.summary.managerApprovalCount
      : data.summary.myApprovalWaiting;
  const sharedQueueCount = isUnitManager ? data.summary.managerSharedQueueCount : 0;
  const urgentCount = isOperationsUser
    ? data.summary.adminQueueUrgent
    : isUnitManager
      ? data.summary.managerAssignedUrgent
      : data.summary.myOpenUrgent;
  const resolvedCount = isOperationsUser ? data.summary.adminCompleted : isUnitManager ? data.summary.managerAssignedCompleted : data.summary.myCompleted;
  const summaryCards = [
    {
      label: "Açık kayıt",
      value: openMyTickets,
      hint: isOperationsUser ? "Takip ettiğiniz aktif işler" : isUnitManager ? "Doğrudan üzerinizdeki açık işler" : "Kapanmamış talepleriniz",
    },
    {
      label: isUnitManager ? "Onay bekleyen" : "Bekleyen iş",
      value: waitingApprovalCount,
      hint: isOperationsUser ? "Sıraya yeni düşen kayıtlar" : isUnitManager ? "Karar bekleyen kayıtlar" : "Onay aşamasındaki talepler",
    },
    {
      label: isUnitManager ? "Birim iş listesi" : "Acil",
      value: isUnitManager ? sharedQueueCount : urgentCount,
      hint: isUnitManager ? "Sahiplenilmeyi bekleyen kayıtlar" : "Hızlı takip gerektiren kayıtlar",
    },
    {
      label: "Tamamlanan",
      value: resolvedCount,
      hint: "Kapatılmayı bekleyen veya yeni tamamlanan işler",
    },
  ];
  const focusItems = isOperationsUser
    ? [
        `${data.adminQueueTickets.filter((ticket) => ticket.status === TicketStatus.NEW).length} yeni kayıt ilk işlem bekliyor.`,
        `${data.summary.adminWaiting} kayıt beklemede tutuluyor.`,
        `${urgentCount} kayıt öncelikli takip gerektiriyor.`,
      ]
    : isUnitManager
      ? [
          `${data.summary.managerApprovalCount} kayıt kararınızı bekliyor.`,
          `${data.summary.managerAssignedInProgress} doğrudan üzerinizdeki kayıt işlemde.`,
          `${data.summary.managerSharedQueueCount} kayıt birim iş listesinde sahiplenilmeyi bekliyor.`,
        ]
      : [
          `${data.summary.myApprovalWaiting} kayıt onay bekliyor.`,
          `${data.summary.myInProgress} kayıt işlemde.`,
          `${data.summary.myWaiting} kayıt beklemede.`,
        ];
  const roleDescription = isOperationsUser
    ? "Kurum genelindeki iş süreçlerini izleyin, yönlendirin ve gerekli dağıtımları yönetin."
    : isUnitManager
      ? "Onay bekleyen kayıtları değerlendirin, doğrudan üzerinizdeki işleri yönetin ve birim iş listesini izleyin."
      : isManager
        ? "Üzerinizdeki kayıtları ve açtığınız süreçleri bu ekrandan takip edin."
        : "Açtığınız kayıtları ve size düşen işleri tek ekrandan takip edin.";

  return (
    <MotionPage>
      <PageShell size="wide">
        <MotionSection id="overview">
          <PageHeader
            eyebrow="İş merkezi"
            title="Genel bakış"
            helpText={roleDescription}
            actions={
              isOperationsUser ? (
                <Button asChild>
                  <a href="/admin">Yönetim alanına geç</a>
                </Button>
              ) : null
            }
            stats={summaryCards.map((card) => ({
              label: card.label,
              value: card.value,
            }))}
          />
        </MotionSection>

        <MotionSection>
          <SectionCard className="hero-panel overflow-hidden">
            <CardHeader className="px-0 pt-0">
              <CardTitle className="text-lg">Bugün odaklanın</CardTitle>
            </CardHeader>
            <MotionGroup className="grid gap-4 text-sm text-muted-foreground md:grid-cols-3">
              {focusItems.map((item) => (
                <MotionItem key={item} className="interactive-panel motion-card rounded-[var(--radius-md)] border border-border/60 bg-card/80 px-4 py-4 text-foreground">
                  {item}
                </MotionItem>
              ))}
            </MotionGroup>
          </SectionCard>
        </MotionSection>

        <MotionSection>
          <WorkspaceOverview
            title={isOperationsUser ? "Bugün karar veya yönlendirme gerektiren başlıklar" : isUnitManager ? "Bugün sizden aksiyon bekleyen işler" : "Bugün takip etmeniz gereken başlıklar"}
            kpis={data.dashboard.kpis}
            actions={data.dashboard.actions}
            riskTickets={data.dashboard.riskTickets}
            recentEvents={data.dashboard.recentEvents}
            workload={data.dashboard.workload}
          />
        </MotionSection>

        <MotionSection>
          <div className="grid gap-6 xl:grid-cols-[0.78fr_1.22fr]">
            <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
              <CardHeader>
                <CardTitle>{isUnitManager ? "Çalışma görünümü" : "Öncelikli görünüm"}</CardTitle>
              </CardHeader>
              <MotionGroup className="grid gap-4 px-6 pb-6">
                {summaryCards.map((card) => (
                  <MotionItem key={card.label} className="interactive-panel motion-card rounded-[var(--radius-md)] border border-border/70 bg-background/70 px-4 py-4">
                    <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">{card.label}</p>
                    <p className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-foreground">{card.value}</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{card.hint}</p>
                  </MotionItem>
                ))}
              </MotionGroup>
            </Card>
            <Card id="my-tickets" className="border-border/70 bg-card/95 shadow-sm">
              <CardHeader>
                <CardTitle>{isOperationsUser ? "Son atanan işler" : isUnitManager ? "Doğrudan üzerimdeki işler" : "Son kayıt hareketleri"}</CardTitle>
              </CardHeader>
              <MotionGroup className="space-y-4 px-6 pb-6">
                {(isOperationsUser ? data.adminQueueTickets : isUnitManager ? data.managerAssignedTickets : data.myTickets).length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border/70 bg-background/70 px-4 py-5">
                    <p className="text-sm text-muted-foreground">Henüz talep yok.</p>
                    <div className="mt-3">
                      <Button asChild variant="outline" size="sm">
                        <a href="/request">Yeni kayıt oluştur</a>
                      </Button>
                    </div>
                  </div>
                ) : (
                  (isOperationsUser ? data.adminQueueTickets : isUnitManager ? data.managerAssignedTickets : data.myTickets).slice(0, 5).map((ticket) => (
                    <MotionItem key={ticket.id}>
                      <Link
                        href={`${isOperationsUser || isUnitManager ? "/incoming-tickets" : "/tickets"}?ticket=${ticket.id}`}
                        className="interactive-panel motion-card block rounded-[var(--radius-md)] border border-border/70 bg-background/70 px-4 py-4 transition hover:border-primary/35 hover:bg-accent/50"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-foreground">{ticket.title}</p>
                            <p className="text-xs text-muted-foreground">{ticket.ticketNo}</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {formatTicketDate(ticket.createdAt)} • {priorityLabel(ticket.priority)}
                            </p>
                          </div>
                          <TicketStatusBadge status={ticket.status} />
                        </div>
                      </Link>
                    </MotionItem>
                  ))
                )}
              </MotionGroup>
            </Card>
          </div>
        </MotionSection>

        {isUnitManager && data.unitQueueTickets.length > 0 && (
          <MotionSection>
            <UnitManagerQueuePanel tickets={data.unitQueueTickets} selectedTicketId={selectedTicketId} />
          </MotionSection>
        )}

        {isOperationsUser && data.adminQueueTickets.length > 0 && (
          <MotionSection>
            <AdminQueuePanel
              tickets={data.adminQueueTickets}
              activeFilter={queueFilter}
              selectedTicketId={selectedTicketId}
            />
          </MotionSection>
        )}
      </PageShell>
    </MotionPage>
  );
}

async function getHomeData(currentUserId: string, role: UserRole) {
  const currentUser = await prisma.user.findUniqueOrThrow({
    where: { id: currentUserId },
    include: {
      unit: true,
    },
  });

  // Get current user's unit manager queue if they're a unit manager
  let unitQueueTickets: TicketQueueRecord[] = [];
  let managerAssignedTickets: Array<{
    id: string;
    ticketNo: string;
    title: string;
    status: TicketStatus;
    priority: TicketPriority;
    createdAt: Date;
  }> = [];
  const myTicketWhere: Prisma.TicketWhereInput = {
    parentTicketId: null,
    OR: [
      { originalRequesterId: currentUserId },
      {
        AND: [
          { originalRequesterId: null },
          { requesterId: currentUserId },
        ],
      },
    ],
  };
  const unitQueueWhere: Prisma.TicketWhereInput =
    role === UserRole.UNIT_MANAGER && currentUser.unitId
      ? {
          requester: {
            unitId: currentUser.unitId,
          },
          requesterId: { not: currentUserId },
          status: TicketStatus.ON_APPROVAL,
        }
      : { id: "__none__" };
  const adminQueueWhere: Prisma.TicketWhereInput = {
    status: {
      in: [
        TicketStatus.APPROVED,
        TicketStatus.NEW,
        TicketStatus.IN_PROGRESS,
        TicketStatus.WAITING,
        TicketStatus.RESOLVED,
        TicketStatus.CLOSED,
        TicketStatus.REJECTED,
      ],
    },
  };
  const managerAssignedWhere: Prisma.TicketWhereInput = {
    assigneeId: currentUserId,
  };
  const managerDirectWorkWhere: Prisma.TicketWhereInput = {
    AND: [
      managerAssignedWhere,
      {
        status: {
          not: TicketStatus.ON_APPROVAL,
        },
      },
    ],
  };
  const sharedQueueWhere: Prisma.TicketWhereInput = {
    assignmentMode: TicketAssignmentMode.UNIT_QUEUE,
    assigneeId: null,
    targetUnitId: currentUser.unitId ?? "__none__",
    status: {
      in: [TicketStatus.NEW, TicketStatus.APPROVED, TicketStatus.IN_PROGRESS, TicketStatus.WAITING],
    },
  };
  const dashboardScopeWhere: Prisma.TicketWhereInput = isDirectorRole(role)
    ? adminQueueWhere
    : role === UserRole.UNIT_MANAGER
      ? {
          OR: [managerAssignedWhere, sharedQueueWhere, unitQueueWhere, myTicketWhere],
        }
      : {
          OR: [{ assigneeId: currentUserId }, myTicketWhere],
        };
  
  if (role === UserRole.UNIT_MANAGER && currentUser.unitId) {
    unitQueueTickets = await prisma.ticket.findMany({
      where: unitQueueWhere,
      include: {
        requester: true,
        device: true,
        issueGroup: true,
        issueTemplate: true,
        comments: {
          include: {
            author: {
              select: {
                fullName: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 10,
        },
        events: {
          where: {
            note: {
              not: null,
            },
          },
          include: {
            actor: {
              select: {
                fullName: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 3,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    managerAssignedTickets = await prisma.ticket.findMany({
      where: managerDirectWorkWhere,
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        ticketNo: true,
        title: true,
        customIssueText: true,
        status: true,
        priority: true,
        createdAt: true,
      },
    }).then((tickets) =>
      tickets.map((ticket) => ({
        id: ticket.id,
        ticketNo: ticket.ticketNo,
        title: ticket.customIssueText || ticket.title,
        status: ticket.status,
        priority: ticket.priority,
        createdAt: ticket.createdAt,
      }))
    );
  }

  let adminQueueTickets: TicketQueueRecord[] = [];

  if (role === UserRole.DIRECTOR) {
    adminQueueTickets = await prisma.ticket.findMany({
      where: adminQueueWhere,
      include: {
        requester: true,
        device: true,
        issueGroup: true,
        issueTemplate: true,
        comments: {
          include: {
            author: {
              select: {
                fullName: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 10,
        },
        events: {
          where: {
            note: {
              not: null,
            },
          },
          include: {
            actor: {
              select: {
                fullName: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 3,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
    });
  }

  const myTickets = await prisma.ticket.findMany({
    where: myTicketWhere,
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const [
    myStatusGroups,
    myUrgentCount,
    myOpenUrgentCount,
    unitApprovalTotal,
    unitQueueUrgent,
    managerAssignedStatusGroups,
    managerAssignedUrgent,
    managerSharedQueueCount,
    adminStatusGroups,
    adminQueueUrgent,
    trendTickets,
    riskyTargets,
    recentEvents,
  ] = await Promise.all([
    prisma.ticket.groupBy({
      by: ["status"],
      where: myTicketWhere,
      _count: { _all: true },
    }),
    prisma.ticket.count({
      where: {
        AND: [myTicketWhere, { priority: TicketPriority.URGENT }],
      },
    }),
    prisma.ticket.count({
      where: {
        AND: [
          myTicketWhere,
          { priority: TicketPriority.URGENT },
          { status: { not: TicketStatus.CLOSED } },
        ],
      },
    }),
    prisma.ticket.count({ where: unitQueueWhere }),
    prisma.ticket.count({
      where: {
        AND: [unitQueueWhere, { priority: TicketPriority.URGENT }],
      },
    }),
    prisma.ticket.groupBy({
      by: ["status"],
      where: managerAssignedWhere,
      _count: { _all: true },
    }),
    prisma.ticket.count({
      where: {
        AND: [
          managerDirectWorkWhere,
          { priority: TicketPriority.URGENT },
          { status: { not: TicketStatus.CLOSED } },
        ],
      },
    }),
    prisma.ticket.count({
      where: sharedQueueWhere,
    }),
    prisma.ticket.groupBy({
      by: ["status"],
      where: adminQueueWhere,
      _count: { _all: true },
    }),
    prisma.ticket.count({
      where: {
        AND: [
          adminQueueWhere,
          { priority: TicketPriority.URGENT },
          { status: { not: TicketStatus.CLOSED } },
        ],
      },
    }),
    prisma.ticket.findMany({
      where: {
        AND: [
          dashboardScopeWhere,
          {
            OR: [
              { createdAt: { gte: getDaysAgo(6) } },
              { resolvedAt: { gte: getDaysAgo(6) } },
            ],
          },
        ],
      },
      select: {
        createdAt: true,
        resolvedAt: true,
        status: true,
      },
    }),
    prisma.ticketServiceTarget.findMany({
      where: {
        status: {
          in: [ServiceTargetStatus.RUNNING, ServiceTargetStatus.PAUSED, ServiceTargetStatus.BREACHED],
        },
        ticket: {
          is: dashboardScopeWhere,
        },
      },
      select: {
        status: true,
        warningAt: true,
        dueAt: true,
        ticket: {
          select: {
            id: true,
            ticketNo: true,
            title: true,
            customIssueText: true,
          },
        },
      },
      orderBy: [{ dueAt: "asc" }],
      take: 12,
    }),
    prisma.ticketEvent.findMany({
      where: {
        visibility: TicketEventVisibility.PUBLIC,
        OR: [
          { note: { not: null } },
          { toStatus: { not: null } },
        ],
        ticket: {
          is: dashboardScopeWhere,
        },
      },
      select: {
        id: true,
        note: true,
        type: true,
        toStatus: true,
        stepLabel: true,
        createdAt: true,
        ticket: {
          select: {
            id: true,
            ticketNo: true,
            title: true,
            customIssueText: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);

  const myStatusCounts = mapStatusCounts(myStatusGroups);
  const managerAssignedStatusCounts = mapStatusCounts(managerAssignedStatusGroups);
  const adminStatusCounts = mapStatusCounts(adminStatusGroups);

  const myOpenTicketsCount = sumStatusCounts(myStatusCounts, [
    TicketStatus.NEW,
    TicketStatus.ON_APPROVAL,
    TicketStatus.APPROVED,
    TicketStatus.IN_PROGRESS,
    TicketStatus.WAITING,
    TicketStatus.RESOLVED,
  ]);
  const myApprovalWaitingCount = myStatusCounts[TicketStatus.ON_APPROVAL];
  const myInProgressCount = myStatusCounts[TicketStatus.IN_PROGRESS];
  const myWaitingCount = myStatusCounts[TicketStatus.WAITING];
  const myCompletedCount = sumStatusCounts(myStatusCounts, [TicketStatus.RESOLVED, TicketStatus.CLOSED]);

  const managerAssignedTotal = sumStatusCounts(managerAssignedStatusCounts, ALL_TICKET_STATUSES);
  const managerAssignedOpen = sumStatusCounts(managerAssignedStatusCounts, [
    TicketStatus.NEW,
    TicketStatus.APPROVED,
    TicketStatus.IN_PROGRESS,
    TicketStatus.WAITING,
    TicketStatus.RESOLVED,
  ]);
  const managerApprovalCount = managerAssignedStatusCounts[TicketStatus.ON_APPROVAL];
  const managerAssignedInProgress = managerAssignedStatusCounts[TicketStatus.IN_PROGRESS];
  const managerAssignedCompleted = sumStatusCounts(managerAssignedStatusCounts, [TicketStatus.RESOLVED, TicketStatus.CLOSED]);

  const adminQueueTotal = sumStatusCounts(adminStatusCounts, ALL_TICKET_STATUSES);
  const adminWaitingWork = sumStatusCounts(adminStatusCounts, [TicketStatus.APPROVED, TicketStatus.NEW]);
  const adminWaiting = adminStatusCounts[TicketStatus.WAITING];
  const adminCompleted = sumStatusCounts(adminStatusCounts, [TicketStatus.RESOLVED, TicketStatus.CLOSED]);
  const trendPoints = buildTrendPoints(trendTickets);
  const approvalActionCount = isDirectorRole(role) || role === UserRole.UNIT_MANAGER
    ? role === UserRole.UNIT_MANAGER
      ? managerApprovalCount
      : adminStatusCounts[TicketStatus.ON_APPROVAL]
    : myApprovalWaitingCount;
  const activeActionCount = isDirectorRole(role)
    ? adminWaitingWork
    : role === UserRole.UNIT_MANAGER
      ? managerAssignedOpen + managerSharedQueueCount
      : myInProgressCount;
  const waitingActionCount = isDirectorRole(role)
    ? adminWaiting
    : role === UserRole.UNIT_MANAGER
      ? managerSharedQueueCount
      : myWaitingCount;
  const openRiskTargets = riskyTargets.filter((target) => target.status === ServiceTargetStatus.BREACHED || target.status === ServiceTargetStatus.RUNNING || target.status === ServiceTargetStatus.PAUSED);
  const nowTimestamp = Date.now();
  const riskTickets = openRiskTargets.slice(0, 4).map((target) => ({
    id: target.ticket.id,
    ticketNo: target.ticket.ticketNo,
    title: target.ticket.customIssueText || target.ticket.title,
    dueLabel: buildDueLabel(target.dueAt, target.status, target.warningAt, nowTimestamp),
    tone: getRiskTone(target.dueAt, target.status, target.warningAt, nowTimestamp),
    href: `${isDirectorRole(role) || role === UserRole.UNIT_MANAGER ? "/incoming-tickets" : "/tickets"}?ticket=${target.ticket.id}`,
  }));
  const workload = [
    {
      label: "Doğrudan üzerimde",
      value: isDirectorRole(role) ? adminWaitingWork : role === UserRole.UNIT_MANAGER ? managerAssignedOpen : myInProgressCount,
      colorClass: "bg-[linear-gradient(90deg,#0284c7_0%,#38bdf8_100%)]",
    },
    {
      label: "Onay / karar",
      value: approvalActionCount,
      colorClass: "bg-[linear-gradient(90deg,#d97706_0%,#f59e0b_100%)]",
    },
    {
      label: "Bekleyen / dış aksiyon",
      value: waitingActionCount,
      colorClass: "bg-[linear-gradient(90deg,#64748b_0%,#94a3b8_100%)]",
    },
    {
      label: "Tamamlanan",
      value: isDirectorRole(role) ? adminCompleted : role === UserRole.UNIT_MANAGER ? managerAssignedCompleted : myCompletedCount,
      colorClass: "bg-[linear-gradient(90deg,#059669_0%,#34d399_100%)]",
    },
  ];
  const dashboardActions = [
    {
      label: "Karar bekleyenler",
      value: approvalActionCount,
      description: isDirectorRole(role) || role === UserRole.UNIT_MANAGER ? "Doğrudan sizden onay veya karar bekleyen kayıtlar." : "Açtığınız ve onay aşamasında bekleyen kayıtlar.",
      href: isDirectorRole(role) || role === UserRole.UNIT_MANAGER ? "/incoming-tickets?filter=ON_APPROVAL" : "/tickets",
      tone: "amber" as const,
    },
    {
      label: "Aktif işler",
      value: activeActionCount,
      description: "Bugün ilerletmeniz gereken aktif kayıtlar.",
      href: isDirectorRole(role) || role === UserRole.UNIT_MANAGER ? "/incoming-tickets?filter=OPEN" : "/tickets",
      tone: "sky" as const,
    },
    {
      label: "Bugün kapananlar",
      value: isDirectorRole(role) ? adminCompleted : role === UserRole.UNIT_MANAGER ? managerAssignedCompleted : myCompletedCount,
      description: "Tamamlanan veya kapanışa yaklaşan kayıtlar.",
      href: isDirectorRole(role) || role === UserRole.UNIT_MANAGER ? "/incoming-tickets?filter=RESOLVED" : "/tickets",
      tone: "emerald" as const,
    },
  ];
  const dashboardRecentEvents = recentEvents.map((event) => ({
    id: event.id,
    ticketNo: event.ticket.ticketNo,
    ticketTitle: event.ticket.customIssueText || event.ticket.title,
    summary: event.note?.trim() || buildEventSummary(event.type, event.stepLabel, event.toStatus),
    createdAtLabel: formatRelativeDate(event.createdAt),
    href: `${isDirectorRole(role) || role === UserRole.UNIT_MANAGER ? "/incoming-tickets" : "/tickets"}?ticket=${event.ticket.id}`,
  }));

  return {
    summary: {
      openMyTickets: myOpenTicketsCount,
      myApprovalWaiting: myApprovalWaitingCount,
      myInProgress: myInProgressCount,
      myWaiting: myWaitingCount,
      myOpenUrgent: myOpenUrgentCount,
      myTicketsUrgent: myUrgentCount,
      myCompleted: myCompletedCount,
      unitApprovalTotal,
      unitQueueUrgent,
      managerAssignedTotal,
      managerAssignedOpen,
      managerApprovalCount,
      managerAssignedUrgent,
      managerAssignedInProgress,
      managerAssignedCompleted,
      managerSharedQueueCount,
      adminQueueTotal,
      adminQueueUrgent,
      adminWaitingWork,
      adminWaiting,
      adminCompleted,
    },
    unitQueueTickets: unitQueueTickets.map((ticket) => ({
      id: ticket.id,
      ticketNo: ticket.ticketNo,
      title: ticket.customIssueText || ticket.title,
      description: ticket.description,
      requester: ticket.requester.fullName,
      device: ticket.device?.name ?? "Cihaz bilgisi yok",
      issueGroup: ticket.issueGroup.name,
      issueTemplate: ticket.issueTemplate?.title ?? "Diğer",
      priority: ticket.priority,
      status: ticket.status,
      createdAt: formatRelativeDate(ticket.createdAt),
      recentActivity: ticket.comments.slice(0, 3).map((comment) => ({
        id: comment.id,
        note: comment.body,
        actorName: comment.author.fullName,
        createdAt: formatRelativeDate(comment.createdAt),
      })),
      updates: ticket.comments.map((comment) => ({
        id: comment.id,
        body: comment.body,
        authorName: comment.author.fullName,
        createdAt: formatRelativeDate(comment.createdAt),
        isInternal: comment.isInternal,
        canManage: canManageTicketUpdate({
          actorRole: role,
          actorId: currentUserId,
          commentAuthorId: comment.authorId,
          assigneeId: ticket.assigneeId,
          requesterId: ticket.requesterId,
          isInternal: comment.isInternal,
        }),
      })),
    })),
    adminQueueTickets: adminQueueTickets.map((ticket) => ({
      id: ticket.id,
      ticketNo: ticket.ticketNo,
      title: ticket.customIssueText || ticket.title,
      description: ticket.description,
      requester: ticket.requester.fullName,
      device: ticket.device?.name ?? "Cihaz bilgisi yok",
      issueGroup: ticket.issueGroup.name,
      issueTemplate: ticket.issueTemplate?.title ?? "Diğer",
      priority: ticket.priority,
      status: ticket.status,
      createdAt: formatRelativeDate(ticket.createdAt),
      recentActivity: ticket.comments.slice(0, 3).map((comment) => ({
        id: comment.id,
        note: comment.body,
        actorName: comment.author.fullName,
        createdAt: formatRelativeDate(comment.createdAt),
      })),
      updates: ticket.comments.map((comment) => ({
        id: comment.id,
        body: comment.body,
        authorName: comment.author.fullName,
        createdAt: formatRelativeDate(comment.createdAt),
        isInternal: comment.isInternal,
        canManage: canManageTicketUpdate({
          actorRole: role,
          actorId: currentUserId,
          commentAuthorId: comment.authorId,
          assigneeId: ticket.assigneeId,
          requesterId: ticket.requesterId,
          isInternal: comment.isInternal,
        }),
      })),
    })),
    managerAssignedTickets,
    myTickets: myTickets.map((ticket) => ({
      id: ticket.id,
      ticketNo: ticket.ticketNo,
      title: ticket.customIssueText || ticket.title,
      status: ticket.status,
      priority: ticket.priority,
      createdAt: ticket.createdAt,
    })),
    dashboard: {
      kpis: [
        {
          label: "Açılan işler",
          value: trendPoints.opened.at(-1) ?? 0,
          deltaLabel: "Bugün açılan kayıtlar",
          tone: "sky" as const,
          href: "/tickets",
          points: trendPoints.opened,
        },
        {
          label: "Kapanan işler",
          value: trendPoints.closed.at(-1) ?? 0,
          deltaLabel: "Bugün sonuçlanan kayıtlar",
          tone: "emerald" as const,
          href: isDirectorRole(role) || role === UserRole.UNIT_MANAGER ? "/incoming-tickets?filter=RESOLVED" : "/tickets",
          points: trendPoints.closed,
        },
        {
          label: "Onay trafiği",
          value: trendPoints.approvals.at(-1) ?? 0,
          deltaLabel: "Bugün onay aşamasına girenler",
          tone: "amber" as const,
          href: isDirectorRole(role) || role === UserRole.UNIT_MANAGER ? "/incoming-tickets?filter=ON_APPROVAL" : "/tickets",
          points: trendPoints.approvals,
        },
        {
          label: "Riskli işler",
          value: riskTickets.length,
          deltaLabel: "Bugün yakın takip gereken kayıtlar",
          tone: "rose" as const,
          href: isDirectorRole(role) || role === UserRole.UNIT_MANAGER ? "/incoming-tickets?filter=OPEN" : "/tickets",
          points: buildRiskTrendPoints(openRiskTargets),
        },
      ],
      actions: dashboardActions,
      workload,
      riskTickets,
      recentEvents: dashboardRecentEvents,
    },
  };
}

const ALL_TICKET_STATUSES: TicketStatus[] = [
  TicketStatus.NEW,
  TicketStatus.ON_APPROVAL,
  TicketStatus.APPROVED,
  TicketStatus.IN_PROGRESS,
  TicketStatus.WAITING,
  TicketStatus.RESOLVED,
  TicketStatus.REJECTED,
  TicketStatus.CLOSED,
];

function mapStatusCounts(
  groups: Array<{
    status: TicketStatus;
    _count: { _all: number };
  }>
) {
  const counts = Object.fromEntries(ALL_TICKET_STATUSES.map((status) => [status, 0])) as Record<TicketStatus, number>;

  for (const group of groups) {
    counts[group.status] = group._count._all;
  }

  return counts;
}

function sumStatusCounts(counts: Record<TicketStatus, number>, statuses: TicketStatus[]) {
  return statuses.reduce((total, status) => total + (counts[status] ?? 0), 0);
}

function priorityLabel(priority: TicketPriority) {
  const labels: Record<TicketPriority, string> = {
    [TicketPriority.LOW]: "Düşük",
    [TicketPriority.MEDIUM]: "Orta",
    [TicketPriority.HIGH]: "Yüksek",
    [TicketPriority.URGENT]: "Acil",
  };

  return labels[priority];
}

function formatTicketDate(value: string | Date) {
  if (typeof value === "string") {
    return value;
  }

  return formatRelativeDate(value);
}

function getDaysAgo(days: number) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - days);
  return date;
}

function buildTrendPoints(
  tickets: Array<{
    createdAt: Date;
    resolvedAt: Date | null;
    status: TicketStatus;
  }>,
) {
  const dayKeys = Array.from({ length: 7 }, (_, index) => {
    const date = getDaysAgo(6 - index);
    return date.toISOString().slice(0, 10);
  });
  const openedMap = new Map(dayKeys.map((key) => [key, 0]));
  const closedMap = new Map(dayKeys.map((key) => [key, 0]));
  const approvalsMap = new Map(dayKeys.map((key) => [key, 0]));

  tickets.forEach((ticket) => {
    const createdKey = ticket.createdAt.toISOString().slice(0, 10);
    if (openedMap.has(createdKey)) {
      openedMap.set(createdKey, (openedMap.get(createdKey) ?? 0) + 1);
    }

    const resolvedKey = ticket.resolvedAt?.toISOString().slice(0, 10);
    if (resolvedKey && closedMap.has(resolvedKey)) {
      closedMap.set(resolvedKey, (closedMap.get(resolvedKey) ?? 0) + 1);
    }

    if (ticket.status === TicketStatus.ON_APPROVAL && openedMap.has(createdKey)) {
      approvalsMap.set(createdKey, (approvalsMap.get(createdKey) ?? 0) + 1);
    }
  });

  return {
    opened: dayKeys.map((key) => openedMap.get(key) ?? 0),
    closed: dayKeys.map((key) => closedMap.get(key) ?? 0),
    approvals: dayKeys.map((key) => approvalsMap.get(key) ?? 0),
  };
}

function buildRiskTrendPoints(
  targets: Array<{
    dueAt: Date;
    status: ServiceTargetStatus;
  }>,
) {
  const dayKeys = Array.from({ length: 7 }, (_, index) => {
    const date = getDaysAgo(6 - index);
    return date.toISOString().slice(0, 10);
  });
  const counts = new Map(dayKeys.map((key) => [key, 0]));

  targets.forEach((target) => {
    const key = target.dueAt.toISOString().slice(0, 10);
    if (counts.has(key)) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  });

  return dayKeys.map((key) => counts.get(key) ?? 0);
}

function getRiskTone(dueAt: Date, status: ServiceTargetStatus, warningAt: Date | null, nowTimestamp: number) {
  if (status === ServiceTargetStatus.BREACHED || dueAt.getTime() < nowTimestamp) {
    return "kritik" as const;
  }

  if (warningAt && warningAt.getTime() <= nowTimestamp) {
    return "uyari" as const;
  }

  return "normal" as const;
}

function buildDueLabel(dueAt: Date, status: ServiceTargetStatus, warningAt: Date | null, nowTimestamp: number) {
  if (status === ServiceTargetStatus.BREACHED || dueAt.getTime() < nowTimestamp) {
    return "Süre aşıldı";
  }

  if (warningAt && warningAt.getTime() <= nowTimestamp) {
    return `Bugün ${formatRelativeDate(dueAt)}`;
  }

  return formatRelativeDate(dueAt);
}

function buildEventSummary(type: string, stepLabel: string | null, toStatus: TicketStatus | null) {
  if (type === "TICKET_CREATED") {
    return stepLabel ? `${stepLabel} adımına alındı.` : "Kayıt oluşturuldu.";
  }

  if (type === "TICKET_STATUS_CHANGED" && toStatus) {
    return stepLabel ? `${stepLabel} adımında ${getStatusLabel(toStatus)} durumuna geçti.` : `${getStatusLabel(toStatus)} durumuna geçti.`;
  }

  return "Kayıtta yeni bir süreç hareketi oluştu.";
}

function getStatusLabel(status: TicketStatus) {
  const labels: Record<TicketStatus, string> = {
    [TicketStatus.NEW]: "Yeni",
    [TicketStatus.ON_APPROVAL]: "Onay bekliyor",
    [TicketStatus.APPROVED]: "Yönlendirildi",
    [TicketStatus.IN_PROGRESS]: "İşlemde",
    [TicketStatus.WAITING]: "Beklemede",
    [TicketStatus.RESOLVED]: "Tamamlandı",
    [TicketStatus.REJECTED]: "Reddedildi",
    [TicketStatus.CLOSED]: "Kapandı",
  };

  return labels[status];
}
