import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { SignInPanel } from "@/components/auth/sign-in-panel";
import { AssignedTicketsPanel } from "@/components/tickets/admin-queue-panel";
import { canManageTicketUpdate, canViewIncomingTickets, getIncomingTicketWhere, isDirectorRole } from "@/lib/permissions";
import {
  RequestClass,
  TicketAssignmentMode,
  TicketBusinessStatus,
  UserRole,
} from "@prisma/client";
import { getLeaveManagerStatusSummary } from "@/lib/leave";
import { getHedefSureOzeti } from "@/lib/hedef-sure";
import { getPrimaryServiceTargetSummary, getTicketServiceTargetSummaries } from "@/lib/service-targets";
import { buildApprovalProgress } from "@/lib/approval-chain";
import { getOwnershipCooldownState, TICKET_OWNERSHIP_COOLDOWN_MINUTES } from "@/lib/ticket-ownership";
import type { Prisma } from "@prisma/client";
import type { IncomingTicketFilterValue } from "@/components/tickets/incoming-ticket-filter";
import type { TicketOperationOption } from "@/lib/ticket-operation-options";

export const dynamic = "force-dynamic";

export default async function IncomingTicketsPage({
  searchParams,
}: {
  searchParams?: Promise<{ ticket?: string; filter?: string }>;
}) {
  const currentUser = await getCurrentUser();
  const resolvedSearchParams = await searchParams;
  const selectedTicketId = resolvedSearchParams?.ticket ?? null;
  const incomingFilter = getIncomingFilterValue(resolvedSearchParams?.filter);

  if (!currentUser) {
    return <SignInPanel />;
  }

  const user = currentUser;

  if (!canViewIncomingTickets(user.role)) {
    return <div className="text-sm text-muted-foreground">Bu alana erişim yetkiniz yok.</div>;
  }

  const globalSettings = await prisma.appSettings.findUnique({
    where: { key: "global" },
    include: {
      directorApprover: {
        select: {
          id: true,
          fullName: true,
        },
      },
    },
  });

  const delegationUnits = await prisma.unit.findMany({
    where: {
      OR: [
        { managerId: { not: user.id } },
        ...(user.managedUnit?.id ? [{ id: { not: user.managedUnit.id } }] : []),
      ],
    },
    select: {
      id: true,
      name: true,
    },
    orderBy: { name: "asc" },
  });

  const tickets = await prisma.ticket.findMany({
    where: getIncomingTicketWhere({
      role: user.role,
      actorId: user.id,
      managedUnitId: user.managedUnit?.id ?? null,
      actorUnitId: user.unit?.id ?? null,
    }),
    include: {
      requester: {
        select: {
          fullName: true,
        },
      },
      device: {
        select: {
          name: true,
        },
      },
      issueGroup: {
        select: {
          name: true,
        },
      },
      targetUnit: {
        select: {
          name: true,
          managerId: true,
          members: {
            where: { isActive: true },
            select: {
              id: true,
              fullName: true,
            },
            orderBy: { fullName: "asc" },
          },
        },
      },
      issueTemplate: {
        select: {
          title: true,
          slug: true,
          requestClass: true,
          approvalLevels: true,
          approvalSteps: {
            orderBy: { sortOrder: "asc" },
            select: {
              role: true,
            },
          },
        },
      },
      leaveRequest: {
        select: {
          gateStatus: true,
        },
      },
      childTickets: {
        select: {
          id: true,
          ticketNo: true,
          title: true,
          status: true,
          assignee: {
            select: {
              fullName: true,
            },
          },
          targetUnit: {
            select: {
              name: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      serviceTargets: {
        include: {
          policy: {
            select: {
              pauseOnWaiting: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const operationTypes = await prisma.operationType.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    select: {
      code: true,
      label: true,
      unitId: true,
      requestClass: true,
      issueTemplateId: true,
    },
  });

  const selectedTicket = selectedTicketId
    ? await prisma.ticket.findFirst({
        where: {
          id: selectedTicketId,
          ...getIncomingTicketWhere({
            role: user.role,
            actorId: user.id,
            managedUnitId: user.managedUnit?.id ?? null,
            actorUnitId: user.unit?.id ?? null,
          }),
        },
        include: {
          requester: {
            select: {
              id: true,
              fullName: true,
              role: true,
              unit: {
                select: {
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
              approvalLines: {
                select: {
                  role: true,
                  approverId: true,
                  approver: {
                    select: {
                      fullName: true,
                    },
                  },
                },
              },
            },
          },
          assignee: {
            select: {
              fullName: true,
            },
          },
          device: {
            select: {
              name: true,
            },
          },
          issueGroup: {
            select: {
              name: true,
            },
          },
          targetUnit: {
            select: {
              name: true,
              managerId: true,
              members: {
                where: { isActive: true },
                select: {
                  id: true,
                  fullName: true,
                },
                orderBy: { fullName: "asc" },
              },
            },
          },
          issueTemplate: {
            select: {
              title: true,
              slug: true,
              requestClass: true,
              approvalLevels: true,
              approvalSteps: {
                orderBy: { sortOrder: "asc" },
                select: {
                  role: true,
                },
              },
            },
          },
          leaveRequest: {
            select: {
              gateStatus: true,
            },
          },
          comments: {
            include: {
              author: {
                select: {
                  fullName: true,
                },
              },
            },
            orderBy: { createdAt: "desc" },
            take: 20,
          },
          events: {
            include: {
              actor: {
                select: {
                  fullName: true,
                },
              },
            },
            orderBy: { createdAt: "desc" },
            take: 20,
          },
          assessments: {
            include: {
              answers: {
                orderBy: [{ answeredAt: "asc" }, { createdAt: "asc" }],
              },
            },
            orderBy: [{ createdAt: "asc" }],
          },
          childTickets: {
            include: {
              assignee: {
                select: {
                  fullName: true,
                },
              },
              targetUnit: {
                select: {
                  name: true,
                },
              },
            },
            orderBy: { createdAt: "asc" },
          },
          serviceTargets: {
            include: {
              policy: {
                select: {
                  pauseOnWaiting: true,
                },
              },
            },
          },
        },
      })
    : null;

  type SelectedTicket = Prisma.TicketGetPayload<{
    include: {
      requester: {
        select: {
          id: true;
          fullName: true;
          role: true;
          unit: {
            select: {
              managerId: true;
              manager: {
                select: {
                  fullName: true;
                };
              };
              managerApproverId: true;
              managerApprover: {
                select: {
                  fullName: true;
                };
              };
            };
          };
          approvalLines: {
            select: {
              role: true;
              approverId: true;
              approver: {
                select: {
                  fullName: true;
                };
              };
            };
          };
        };
      };
      assignee: {
        select: {
          fullName: true;
        };
      };
      device: {
        select: {
          name: true;
        };
      };
      issueGroup: {
        select: {
          name: true;
        };
      };
      issueTemplate: {
        select: {
          title: true;
          slug: true;
          requestClass: true;
          approvalLevels: true;
          approvalSteps: {
            select: {
              role: true;
            };
          };
        };
      };
      leaveRequest: {
        select: {
          gateStatus: true;
        };
      };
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
      assessments: {
        include: {
          answers: true;
        };
      };
      childTickets: {
        include: {
          assignee: {
            select: {
              fullName: true;
            };
          };
          targetUnit: {
            select: {
              name: true;
            };
          };
        };
      };
      serviceTargets: {
        include: {
          policy: {
            select: {
              pauseOnWaiting: true;
            };
          };
        };
      };
    };
  }>;

  function buildSelectedTicketData(ticket: NonNullable<SelectedTicket>) {
    const isDirector = isDirectorRole(user.role);
    const latestOwnershipEvent =
      ticket.events.find(
        (event) =>
          event.type === "TICKET_OWNERSHIP_CHANGED" &&
          (event.decisionKey === "claimed_from_unit_queue" || event.decisionKey === "returned_to_unit_queue"),
      ) ?? null;
    const ownershipCooldown = getOwnershipCooldownState(latestOwnershipEvent?.createdAt ?? null);
    const ownershipAvailableAtLabel = ownershipCooldown.expiresAt
      ? new Intl.DateTimeFormat("tr-TR", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Europe/Istanbul",
        }).format(ownershipCooldown.expiresAt)
      : null;

    return {
      recentActivity: ticket.events
        .filter((event) => event.note?.trim())
        .slice(0, 5)
        .map((event) => ({
          id: event.id,
          note: event.note?.trim() ?? "",
          actorName: event.actor?.fullName ?? "Sistem",
          createdAt: new Intl.DateTimeFormat("tr-TR", {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          }).format(event.createdAt),
        })),
      updates: ticket.comments.map((comment) => ({
        id: comment.id,
        body: comment.body,
        authorName: comment.author.fullName,
        createdAt: new Intl.DateTimeFormat("tr-TR", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }).format(comment.createdAt),
        isInternal: comment.isInternal,
        canManage:
          canManageTicketUpdate({
            actorRole: user.role,
            actorId: user.id,
            commentAuthorId: comment.authorId,
            assigneeId: ticket.assigneeId,
            requesterId: ticket.requesterId,
            isInternal: comment.isInternal,
          }),
      })),
      timeline: ticket.events.map((event) => ({
        type: event.type,
        createdAt: event.createdAt,
        note: event.note,
        actorName: event.actor?.fullName ?? null,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
      })),
      approvalFlow: buildApprovalProgress({
        requesterId: ticket.requester.id,
        requesterRole: ticket.requester.role,
        unitManagerId: ticket.requester.unit?.managerId ?? null,
        unitManagerName: ticket.requester.unit?.manager.fullName ?? null,
        managerApproverId: ticket.requester.unit?.managerApproverId ?? null,
        managerApproverName: ticket.requester.unit?.managerApprover?.fullName ?? null,
        directorApproverId: globalSettings?.directorApproverId ?? null,
        directorApproverName: globalSettings?.directorApprover?.fullName ?? null,
        approvalLines: ticket.requester.approvalLines.map((line) => ({
          role: line.role,
          approverId: line.approverId,
          approverName: line.approver.fullName,
        })),
        approvalLevelCurrent: ticket.approvalLevelCurrent,
        approvalLevelRequired: ticket.approvalLevelRequired,
        status: ticket.status,
        templateApprovalLevels: ticket.issueTemplate?.approvalLevels ?? null,
        templateApprovalRoles: ticket.issueTemplate?.approvalSteps.map((step) => step.role) ?? [],
        templateSlug: ticket.issueTemplate?.slug ?? null,
      }),
      assessments: ticket.assessments.map((assessment) => ({
        id: assessment.id,
        assessmentKey: assessment.assessmentKey,
        title: assessment.title,
        status: assessment.status,
        ownerUserId: assessment.ownerUserId,
        ownerUnitId: assessment.ownerUnitId,
        configJson: assessment.configJson,
        canSubmit:
          assessment.status !== "COMPLETED" &&
          (isDirector ||
            assessment.ownerUserId === user.id ||
            (!!assessment.ownerUnitId && assessment.ownerUnitId === user.unit?.id) ||
            ticket.assigneeId === user.id),
        answers: assessment.answers.map((answer) => ({
          id: answer.id,
          questionKey: answer.questionKey,
          answerType: answer.answerType,
          valueBoolean: answer.valueBoolean,
          valueText: answer.valueText,
          valueNumber: answer.valueNumber?.toString() ?? null,
          valueJson: answer.valueJson,
          answeredAt: answer.answeredAt
            ? new Intl.DateTimeFormat("tr-TR", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }).format(answer.answeredAt)
            : null,
        })),
      })),
      childTickets: ticket.childTickets.map((childTicket) => ({
        id: childTicket.id,
        ticketNo: childTicket.ticketNo,
        title: childTicket.title,
        unitName: childTicket.targetUnit?.name ?? null,
        status: childTicket.status,
        assigneeName: childTicket.assignee?.fullName ?? null,
      })),
      serviceTargets: getTicketServiceTargetSummaries(ticket.serviceTargets),
      intakeEntries: formatIntakeEntries(ticket.intakeDataJson),
      ownershipCooldownActive: ownershipCooldown.active,
      ownershipCooldownMessage:
        ownershipCooldown.active && ownershipAvailableAtLabel
          ? `Sahiplenme ve listeye geri bırakma işlemleri aynı kayıt için ${TICKET_OWNERSHIP_COOLDOWN_MINUTES} dakika arayla yapılabilir. Bu kayıtta sonraki uygun saat: ${ownershipAvailableAtLabel}.`
          : null,
    };
  }

  const selectedTicketData =
    selectedTicket && selectedTicket.id
      ? buildSelectedTicketData(selectedTicket)
      : null;

  const baseRows = tickets.map((ticket) => {
    const hedefSure =
      getPrimaryServiceTargetSummary(ticket.serviceTargets) ??
      getHedefSureOzeti({
        createdAt: ticket.createdAt,
        durum: ticket.status,
        priority: ticket.priority,
        requestClass: ticket.issueTemplate?.requestClass ?? null,
        templateSlug: ticket.issueTemplate?.slug ?? null,
      });

    return {
    id: ticket.id,
    ticketNo: ticket.ticketNo,
    title: ticket.customIssueText || ticket.title,
    description: ticket.description,
    requester: ticket.requester?.fullName ?? "-",
    device: ticket.device?.name ?? "Talep kaydı",
    issueGroup: ticket.issueGroup.name,
    issueTemplate: ticket.issueTemplate?.title ?? "Diğer",
    issueTemplateId: ticket.issueTemplateId,
    issueTemplateRequestClass: ticket.issueTemplate?.requestClass ?? null,
    targetUnitName: ticket.targetUnit?.name ?? null,
    targetUnitId: ticket.targetUnitId,
    leaveStatusSummary: ticket.leaveRequest
      ? getLeaveManagerStatusSummary({
          ticketStatus: ticket.status,
          gateStatus: ticket.leaveRequest.gateStatus,
        })
      : null,
    hedefSure,
    priority: ticket.priority,
    status: ticket.status,
    canOperate:
      !(
        ticket.businessStatus === TicketBusinessStatus.WAITING_EXTERNAL &&
        ticket.childTickets.some((child) => child.status !== "RESOLVED" && child.status !== "CLOSED")
      ) &&
      (user.role === UserRole.DIRECTOR || ticket.assigneeId === user.id),
    canApprove: ticket.assigneeId === user.id,
    canClaim:
      ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE &&
      !ticket.assigneeId &&
      (ticket.targetUnitId === user.unit?.id || isDirectorRole(user.role)),
    canRelease:
      ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE &&
      (ticket.assigneeId === user.id || isDirectorRole(user.role)),
    canAssign:
      ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE &&
      !ticket.assigneeId &&
      (ticket.targetUnit?.managerId === user.id || isDirectorRole(user.role)),
    canDelegate:
      !ticket.parentTicketId &&
      !(
        ticket.businessStatus === TicketBusinessStatus.WAITING_EXTERNAL &&
        ticket.childTickets.some((child) => child.status !== "RESOLVED" && child.status !== "CLOSED")
      ) &&
      (user.role === UserRole.DIRECTOR || ticket.assigneeId === user.id) &&
      ticket.status !== "RESOLVED" &&
      ticket.status !== "CLOSED",
    assignableMembers: ticket.targetUnit?.members ?? [],
    availableUnits: delegationUnits.filter((unit) => unit.id !== ticket.targetUnitId),
    createdAt: new Intl.DateTimeFormat("tr-TR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(ticket.createdAt),
    recentActivity: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.recentActivity : [],
    updates: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.updates : [],
    timeline: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.timeline : [],
    approvalFlow: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.approvalFlow : null,
    operationOptions: getApplicableOperationOptions(operationTypes, {
      targetUnitId: ticket.targetUnitId,
      issueTemplateId: ticket.issueTemplateId,
      requestClass: ticket.issueTemplate?.requestClass ?? null,
    }),
    requestModel: ticket.requestModel,
    businessStatus: ticket.businessStatus,
    intakeEntries: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.intakeEntries : [],
    assessments: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.assessments : [],
    childTickets: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.childTickets : [],
    serviceTargets: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.serviceTargets : getTicketServiceTargetSummaries(ticket.serviceTargets),
    parentTicketId: ticket.parentTicketId,
    ownershipCooldownActive: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.ownershipCooldownActive : false,
    ownershipCooldownMessage: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.ownershipCooldownMessage : null,
  };
  });
  const filteredRows = filterIncomingRows(baseRows, incomingFilter);
  const recentRows = (rows: typeof baseRows) => rows.slice(0, 5);

  const sections =
    user.role === UserRole.UNIT_MANAGER
      ? [
          {
            label: "Onay bekleyenler",
            description: "Sizin onayınızı bekleyen kayıtlar",
            tickets: recentRows(filteredRows.filter((ticket) => ticket.canApprove && ticket.status === "ON_APPROVAL")),
          },
          {
            label: "Birim iş listesi",
            description: "",
            tickets: recentRows(filteredRows.filter((ticket) => ticket.canClaim)),
          },
          {
            label: "Doğrudan bana atananlar",
            description: "Sizin işlem yapacağınız kayıtlar",
            tickets: recentRows(filteredRows.filter((ticket) => ticket.canOperate && ticket.status !== "ON_APPROVAL")),
          },
          {
            label: "Departman görünümü",
            description: "Departman kapsamındaki diğer kayıtlar",
            tickets: recentRows(
              filteredRows.filter(
                (ticket) =>
                  !ticket.canOperate &&
                  !ticket.canApprove &&
                  !ticket.canClaim &&
                  !ticket.canAssign,
              ),
            ),
          },
        ].filter((section) => section.tickets.length > 0)
      : isDirectorRole(user.role)
        ? [
            {
              label: "Kurumsal iş listesi",
              description: "Kurum genelinde sahiplenilmeyi bekleyen kayıtlar",
              tickets: recentRows(filteredRows.filter((ticket) => ticket.canClaim)),
            },
            {
              label: "Doğrudan bana atananlar",
              description: "Doğrudan sizin üzerinizde olan kayıtlar",
              tickets: recentRows(filteredRows.filter((ticket) => ticket.canOperate && ticket.status !== "ON_APPROVAL")),
            },
            {
              label: "Onay bekleyenler",
              description: "Doğrudan sizin onayınızı bekleyen kayıtlar",
              tickets: recentRows(filteredRows.filter((ticket) => ticket.canApprove && ticket.status === "ON_APPROVAL")),
            },
          ].filter((section) => section.tickets.length > 0)
      : [
          {
            label: "Benim işlerim",
            description: `${filteredRows.filter((ticket) => !ticket.canClaim).length} kayıt`,
            tickets: recentRows(filteredRows.filter((ticket) => !ticket.canClaim)),
          },
          {
            label: "Birim iş listesi",
            description: `${filteredRows.filter((ticket) => ticket.canClaim).length} kayıt`,
            tickets: recentRows(filteredRows.filter((ticket) => ticket.canClaim)),
          },
        ].filter((section) => section.tickets.length > 0);

  const onayCount = filteredRows.filter((ticket) => ticket.canApprove && ticket.status === "ON_APPROVAL").length;
  const gorevCount = filteredRows.filter((ticket) => ticket.canOperate && ticket.status !== "ON_APPROVAL").length;
  const izlemeCount = filteredRows.filter((ticket) => ticket.canClaim).length;

  return (
    <div className="space-y-6">
      {!selectedTicketId ? (
        <section className="hero-panel p-5">
          <div className="space-y-3">
            <div className="space-y-1">
              <h1 className="text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
                {user.role === UserRole.UNIT_MANAGER ? "Görevler ve onaylar" : "Görevlerim"}
              </h1>
              <p className="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
                {user.role === UserRole.UNIT_MANAGER
                  ? "Önce karar bekleyen kayıtları, ardından doğrudan size atanan işleri değerlendirin."
                  : "Size atanmış işleri bu alandan yönetin ve adım adım ilerletin."}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-border/70 bg-background/80 px-4 py-4">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Onay bekleyen</p>
                <p className="mt-2 text-3xl font-semibold text-foreground">{onayCount}</p>
              </div>
              <div className="rounded-2xl border border-border/70 bg-background/80 px-4 py-4">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Doğrudan bende</p>
                <p className="mt-2 text-3xl font-semibold text-foreground">{gorevCount}</p>
              </div>
              <div className="rounded-2xl border border-border/70 bg-background/80 px-4 py-4">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Birim iş listesi</p>
                <p className="mt-2 text-3xl font-semibold text-foreground">{izlemeCount}</p>
              </div>
            </div>
          </div>
        </section>
      ) : null}
      <AssignedTicketsPanel
        title={user.role === UserRole.UNIT_MANAGER ? "Görevler ve onaylar" : "Görevlerim"}
        tickets={baseRows}
        sections={sections}
        emptyMessage="Bu kapsamda talep yok."
        basePath={incomingFilter === "OPEN" ? "/incoming-tickets" : `/incoming-tickets?filter=${incomingFilter}`}
        selectedTicketId={selectedTicketId}
        showItActions
        variant="incoming"
        incomingFilterValue={incomingFilter}
      />
    </div>
  );
}

function formatIntakeEntries(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return [];
  }

  return Object.entries(value as Record<string, Prisma.JsonValue>).map(([key, entryValue]) => ({
    key,
    label: humanizeToken(key),
    value:
      typeof entryValue === "boolean"
        ? entryValue
          ? "Evet"
          : "Hayır"
        : typeof entryValue === "number"
          ? String(entryValue)
          : typeof entryValue === "string"
            ? entryValue
            : JSON.stringify(entryValue),
  }));
}

function humanizeToken(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (letter) => letter.toLocaleUpperCase("tr-TR"));
}

function getApplicableOperationOptions(
  operationTypes: Array<{
    code: string;
    label: string;
    unitId: string | null;
    requestClass: RequestClass | null;
    issueTemplateId: number | null;
  }>,
  context: {
    targetUnitId: string | null;
    issueTemplateId: number | null;
    requestClass: string | null;
  }
): TicketOperationOption[] {
  return operationTypes
    .filter((operationType) => {
      if (operationType.unitId && operationType.unitId !== context.targetUnitId) {
        return false;
      }

      if (operationType.issueTemplateId && operationType.issueTemplateId !== context.issueTemplateId) {
        return false;
      }

      if (operationType.requestClass && operationType.requestClass !== context.requestClass) {
        return false;
      }

      return true;
    })
    .map((operationType) => ({
      value: operationType.code,
      label: operationType.label,
    }));
}

function getIncomingFilterValue(value?: string): IncomingTicketFilterValue {
  switch (value) {
    case "ALL":
    case "NEW":
    case "ON_APPROVAL":
    case "APPROVED":
    case "IN_PROGRESS":
    case "WAITING":
    case "RESOLVED":
    case "CLOSED":
    case "REJECTED":
      return value;
    default:
      return "OPEN";
  }
}

function filterIncomingRows<
  T extends {
    status: string;
  },
>(rows: T[], filter: IncomingTicketFilterValue) {
  if (filter === "ALL") {
    return rows;
  }

  if (filter === "OPEN") {
    return rows.filter(
      (ticket) =>
        ticket.status !== "RESOLVED" &&
        ticket.status !== "CLOSED" &&
        ticket.status !== "REJECTED",
    );
  }

  return rows.filter((ticket) => ticket.status === filter);
}
