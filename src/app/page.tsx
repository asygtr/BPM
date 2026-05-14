import { TicketAssignmentMode, TicketPriority, TicketStatus, UserRole, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AdminQueuePanel, UnitManagerQueuePanel } from "@/components/tickets/admin-queue-panel";
import { SignInPanel } from "@/components/auth/sign-in-panel";
import { getCurrentUser } from "@/lib/auth";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { MotionGroup, MotionItem, MotionPage, MotionSection } from "@/components/motion-system";
import { canManageTicketUpdate, isDirectorRole, isUnitManagerRole } from "@/lib/permissions";
import { timeAsync } from "@/lib/performance-monitor";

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
      <MotionPage className="space-y-6">
        <MotionSection className="hero-panel p-6">
          <div className="space-y-3">
            <Badge className="w-fit border border-border bg-background text-muted-foreground">
              Sistem yönetimi
            </Badge>
            <h1 className="text-3xl font-semibold tracking-tight text-foreground md:text-4xl">Yönetim merkezi</h1>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
              Bu hesap yalnızca sistem ayarları, kullanıcı yönetimi ve akış tanımları için kullanılır. Talep içeriği bu rolde görüntülenmez.
            </p>
            <a
              href="/admin"
              className="motion-chip inline-flex rounded-2xl border border-primary/20 bg-primary px-5 py-3 text-sm font-medium text-primary-foreground shadow-[var(--shadow-sm)] transition hover:bg-primary/90"
            >
              Yönetim alanına geç
            </a>
          </div>
        </MotionSection>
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
    <MotionPage className="space-y-6">
      <MotionSection
        id="overview"
        className="hero-panel overflow-hidden p-6"
      >
        <div className="space-y-6">
            <div className="space-y-3">
              <h1 className="max-w-3xl text-3xl font-semibold tracking-[-0.035em] text-foreground md:text-5xl">Genel bakış</h1>
              <p className="max-w-2xl text-sm leading-6 text-muted-foreground md:text-[15px] md:leading-7">
                {roleDescription}
              </p>
            </div>
            <MotionGroup className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {summaryCards.map((card) => (
                <MotionItem key={card.label} className="interactive-panel motion-card rounded-[var(--radius-xl)] border border-border/70 bg-[hsl(var(--surface-1)/0.82)] px-5 py-5 shadow-[var(--shadow-sm)]">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{card.label}</p>
                  <p className="mt-3 text-4xl font-semibold tracking-[-0.04em] text-foreground">{card.value}</p>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{card.hint}</p>
                </MotionItem>
              ))}
            </MotionGroup>
            <Card className="border-border/70 bg-[hsl(var(--surface-1)/0.78)] shadow-[var(--shadow-sm)]">
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">Bugün odaklanın</CardTitle>
              </CardHeader>
              <MotionGroup className="grid gap-3 px-5 pb-5 text-sm text-muted-foreground md:grid-cols-3">
                {focusItems.map((item) => (
                  <MotionItem key={item} className="interactive-panel motion-card rounded-2xl border border-border/60 bg-card/80 px-4 py-3 text-foreground">
                    {item}
                  </MotionItem>
                ))}
              </MotionGroup>
            </Card>
            {isOperationsUser && (
              <a
                href="/admin"
                className="motion-chip inline-flex rounded-2xl border border-primary/20 bg-primary px-5 py-3 text-sm font-medium text-primary-foreground shadow-[var(--shadow-sm)] transition hover:bg-primary/90"
              >
                Yönetim alanına geç
              </a>
            )}
        </div>
      </MotionSection>

      <MotionSection>
        <div className="grid gap-5 xl:grid-cols-[0.78fr_1.22fr]">
          <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
            <CardHeader>
              <CardTitle>{isUnitManager ? "Çalışma görünümü" : "Öncelikli görünüm"}</CardTitle>
            </CardHeader>
            <MotionGroup className="grid gap-3 px-6 pb-6">
              {summaryCards.map((card) => (
                <MotionItem key={card.label} className="interactive-panel motion-card rounded-2xl border border-border/70 bg-background/70 px-4 py-4">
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
            <MotionGroup className="space-y-3 px-6 pb-6">
              {(isOperationsUser ? data.adminQueueTickets : isUnitManager ? data.managerAssignedTickets : data.myTickets).length === 0 ? (
                <p className="text-sm text-muted-foreground">Henüz talep yok.</p>
              ) : (
                (isOperationsUser ? data.adminQueueTickets : isUnitManager ? data.managerAssignedTickets : data.myTickets).slice(0, 5).map((ticket) => (
                  <MotionItem key={ticket.id} className="interactive-panel motion-card rounded-2xl border border-border/70 bg-background/70 px-4 py-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{ticket.title}</p>
                        <p className="text-xs text-muted-foreground">{ticket.ticketNo}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatTicketDate(ticket.createdAt)} • {priorityLabel(ticket.priority)}
                        </p>
                      </div>
                      <StatusBadge status={ticket.status} />
                    </div>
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
    OR: [
      { status: TicketStatus.APPROVED },
      { status: TicketStatus.NEW },
      { status: TicketStatus.IN_PROGRESS },
      { status: TicketStatus.WAITING },
      { status: TicketStatus.RESOLVED },
      { status: TicketStatus.CLOSED },
      { status: TicketStatus.REJECTED },
    ],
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
    myOpenTicketsCount,
    myApprovalWaitingCount,
    myInProgressCount,
    myWaitingCount,
    myOpenUrgentCount,
    myUrgentCount,
    myCompletedCount,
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
  ] = await prisma.$transaction([
    prisma.ticket.count({
      where: {
        AND: [
          myTicketWhere,
          { status: { notIn: [TicketStatus.CLOSED, TicketStatus.REJECTED] } },
        ],
      },
    }),
    prisma.ticket.count({
      where: {
        AND: [myTicketWhere, { status: TicketStatus.ON_APPROVAL }],
      },
    }),
    prisma.ticket.count({
      where: {
        AND: [myTicketWhere, { status: TicketStatus.IN_PROGRESS }],
      },
    }),
    prisma.ticket.count({
      where: {
        AND: [myTicketWhere, { status: TicketStatus.WAITING }],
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
    prisma.ticket.count({
      where: {
        AND: [myTicketWhere, { priority: TicketPriority.URGENT }],
      },
    }),
    prisma.ticket.count({
      where: {
        AND: [myTicketWhere, { status: { in: [TicketStatus.RESOLVED, TicketStatus.CLOSED] } }],
      },
    }),
    prisma.ticket.count({ where: unitQueueWhere }),
    prisma.ticket.count({
      where: {
        AND: [unitQueueWhere, { priority: TicketPriority.URGENT }],
      },
    }),
    prisma.ticket.count({ where: managerAssignedWhere }),
    prisma.ticket.count({
      where: {
        AND: [
          managerDirectWorkWhere,
          { status: { notIn: [TicketStatus.CLOSED, TicketStatus.REJECTED] } },
        ],
      },
    }),
    prisma.ticket.count({
      where: {
        AND: [managerAssignedWhere, { status: TicketStatus.ON_APPROVAL }],
      },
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
      where: {
        AND: [managerDirectWorkWhere, { status: TicketStatus.IN_PROGRESS }],
      },
    }),
    prisma.ticket.count({
      where: {
        AND: [managerDirectWorkWhere, { status: { in: [TicketStatus.RESOLVED, TicketStatus.CLOSED] } }],
      },
    }),
    prisma.ticket.count({
      where: {
        assignmentMode: TicketAssignmentMode.UNIT_QUEUE,
        assigneeId: null,
        targetUnitId: currentUser.unitId ?? "__none__",
        status: {
          in: [TicketStatus.NEW, TicketStatus.APPROVED, TicketStatus.IN_PROGRESS, TicketStatus.WAITING],
        },
      },
    }),
    prisma.ticket.count({ where: adminQueueWhere }),
    prisma.ticket.count({
      where: {
        AND: [
          adminQueueWhere,
          { priority: TicketPriority.URGENT },
          { status: { not: TicketStatus.CLOSED } },
        ],
      },
    }),
    prisma.ticket.count({
      where: {
        AND: [
          adminQueueWhere,
          { status: { in: [TicketStatus.APPROVED, TicketStatus.NEW] } },
        ],
      },
    }),
    prisma.ticket.count({
      where: {
        AND: [adminQueueWhere, { status: TicketStatus.WAITING }],
      },
    }),
    prisma.ticket.count({
      where: {
        AND: [adminQueueWhere, { status: { in: [TicketStatus.RESOLVED, TicketStatus.CLOSED] } }],
      },
    }),
  ]);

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
  };
}

function StatusBadge({ status }: { status: TicketStatus }) {
  const labels: Record<TicketStatus, string> = {
    [TicketStatus.NEW]: "Yeni",
    [TicketStatus.ON_APPROVAL]: "Onay Bekliyor",
    [TicketStatus.APPROVED]: "Yönlendirildi",
    [TicketStatus.IN_PROGRESS]: "İşlemde",
    [TicketStatus.WAITING]: "Beklemede",
    [TicketStatus.RESOLVED]: "Tamamlandı",
    [TicketStatus.REJECTED]: "Reddedildi",
    [TicketStatus.CLOSED]: "Kapandı",
  };

  const colors: Record<TicketStatus, string> = {
    [TicketStatus.NEW]: "bg-sky-50 text-sky-700 border border-sky-200",
    [TicketStatus.ON_APPROVAL]: "bg-amber-50 text-amber-700 border border-amber-200",
    [TicketStatus.APPROVED]: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    [TicketStatus.IN_PROGRESS]: "bg-blue-50 text-blue-700 border border-blue-200",
    [TicketStatus.WAITING]: "bg-slate-100 text-slate-700 border border-slate-200",
    [TicketStatus.RESOLVED]: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    [TicketStatus.REJECTED]: "bg-rose-50 text-rose-700 border border-rose-200",
    [TicketStatus.CLOSED]: "bg-slate-100 text-slate-700 border border-slate-200",
  };

  return (
    <Badge className={colors[status] || "bg-slate-100 text-slate-700"}>
      {labels[status]}
    </Badge>
  );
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
