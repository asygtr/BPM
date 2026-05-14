import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { SignInPanel } from "@/components/auth/sign-in-panel";
import { TicketListTable } from "@/components/tickets/ticket-list-table";
import { Badge } from "@/components/ui/badge";
import { canManageTicketUpdate, canViewOutgoingTickets, getOutgoingTicketWhere } from "@/lib/permissions";
import { getLeaveManagerStatusSummary } from "@/lib/leave";
import { getHedefSureOzeti } from "@/lib/hedef-sure";
import { getPrimaryServiceTargetSummary, getTicketServiceTargetSummaries } from "@/lib/service-targets";
import { buildApprovalProgress } from "@/lib/approval-chain";
import type { Prisma } from "@prisma/client";
import { TicketAssignmentMode, TicketEventVisibility } from "@prisma/client";

export const dynamic = "force-dynamic";

const requesterVisibleTimelineEventTypes = new Set([
  "TICKET_CREATED",
  "TICKET_APPROVED",
  "TICKET_REJECTED",
  "TICKET_STATUS_CHANGED",
  "TICKET_REOPENED",
  "LEAVE_GATE_EXIT_MARKED",
]);

export default async function TicketsPage({
  searchParams,
}: {
  searchParams?: Promise<{ ticket?: string }>;
}) {
  const currentUser = await getCurrentUser();
  const resolvedSearchParams = await searchParams;
  const selectedTicketId = resolvedSearchParams?.ticket ?? null;

  if (!currentUser) {
    return <SignInPanel />;
  }

  const user = currentUser;

  if (!canViewOutgoingTickets(user.role)) {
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

  const tickets = await prisma.ticket.findMany({
    where: {
      ...getOutgoingTicketWhere({
        role: user.role,
        actorId: user.id,
        managedUnitId: user.managedUnit?.id ?? null,
      }),
      parentTicketId: null,
    },
    include: {
      assignee: {
        select: {
          fullName: true,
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

  const selectedTicket = selectedTicketId
    ? await prisma.ticket.findFirst({
        where: {
          id: selectedTicketId,
          ...getOutgoingTicketWhere({
            role: user.role,
            actorId: user.id,
            managedUnitId: user.managedUnit?.id ?? null,
          }),
          parentTicketId: null,
        },
        include: {
          assignee: {
            select: {
              fullName: true,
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
          requester: {
            select: {
              id: true,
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
      assignee: {
        select: {
          fullName: true;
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
      requester: {
        select: {
          id: true;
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
    const visibleComments = ticket.comments.filter((comment) => !comment.isInternal);

    return {
      updates: visibleComments.map((comment) => ({
        id: comment.id,
        body: comment.body,
        authorName: comment.author.fullName,
        createdAt: comment.createdAt,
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
      timeline: ticket.events
        .filter((event) => requesterVisibleTimelineEventTypes.has(event.type) && event.visibility === TicketEventVisibility.PUBLIC)
        .map((event) => ({
        type: event.type,
        createdAt: event.createdAt,
        note: event.type === "TICKET_STATUS_CHANGED" ? null : event.note,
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
      intakeEntries: formatIntakeEntries(ticket.intakeDataJson),
      serviceTargets: getTicketServiceTargetSummaries(ticket.serviceTargets),
    };
  }

  const selectedTicketData =
    selectedTicket && selectedTicket.id
      ? buildSelectedTicketData(selectedTicket)
      : null;

  const acikCount = tickets.filter((ticket) => ticket.status !== "CLOSED" && ticket.status !== "REJECTED").length;
  const onayCount = tickets.filter((ticket) => ticket.status === "ON_APPROVAL").length;
  const kapaliCount = tickets.filter((ticket) => ticket.status === "CLOSED").length;

  return (
    <div className="space-y-6">
      <section className="hero-panel p-5">
        <div className="space-y-3">
          <Badge className="w-fit border border-violet-200 bg-violet-50 text-violet-700">
            Takip alanı
          </Badge>
          <div className="space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground md:text-4xl">Açtığım kayıtlar</h1>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
              Açtığınız kayıtların hangi adımda olduğunu, kimde beklediğini ve ne zaman sonuçlandığını bu alandan izleyin.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-border/70 bg-background/80 px-4 py-4">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Açık kayıt</p>
              <p className="mt-2 text-3xl font-semibold text-foreground">{acikCount}</p>
            </div>
            <div className="rounded-2xl border border-border/70 bg-background/80 px-4 py-4">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Onay bekleyen</p>
              <p className="mt-2 text-3xl font-semibold text-foreground">{onayCount}</p>
            </div>
            <div className="rounded-2xl border border-border/70 bg-background/80 px-4 py-4">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Kapanan</p>
              <p className="mt-2 text-3xl font-semibold text-foreground">{kapaliCount}</p>
            </div>
          </div>
        </div>
      </section>
      <TicketListTable
        title="Açtığım kayıtlar"
        rows={tickets.map((ticket) => ({
          id: ticket.id,
          ticketNo: ticket.ticketNo,
          createdAt: ticket.createdAt,
          title: ticket.customIssueText || ticket.title,
          description: ticket.description,
          status: ticket.status,
          priority: ticket.priority,
          assignee:
            ticket.assignee?.fullName ??
            (ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE
              ? `${ticket.targetUnit?.name ?? "İlgili birim"} iş listesi`
              : null),
          issueGroup: ticket.issueGroup.name,
          issueTemplate: ticket.issueTemplate?.title ?? "Diğer",
          leaveStatusSummary: ticket.leaveRequest
            ? getLeaveManagerStatusSummary({
                ticketStatus: ticket.status,
                gateStatus: ticket.leaveRequest.gateStatus,
              })
            : null,
          businessStatus: ticket.businessStatus,
          hedefSure:
            getPrimaryServiceTargetSummary(ticket.serviceTargets) ??
            getHedefSureOzeti({
              createdAt: ticket.createdAt,
              durum: ticket.status,
              priority: ticket.priority,
              requestClass: ticket.issueTemplate?.requestClass ?? null,
              templateSlug: ticket.issueTemplate?.slug ?? null,
            }),
          approvalFlow: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.approvalFlow : null,
          intakeEntries: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.intakeEntries : [],
          serviceTargets: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.serviceTargets : getTicketServiceTargetSummaries(ticket.serviceTargets),
          updates: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.updates : [],
          timeline: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.timeline : [],
          canReopen: ticket.status === "CLOSED",
        }))}
        emptyMessage="Henüz kayıt açmadınız."
        assigneeLabel="Şu an sorumlu"
        basePath="/tickets"
        selectedTicketId={selectedTicketId}
        variant="outgoing"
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
