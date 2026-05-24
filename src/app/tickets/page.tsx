import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { formatIntakeEntries } from "@/lib/ticket-display-utils";
import { REQUESTER_VISIBLE_EVENT_TYPES } from "@/lib/app-constants";
import { SignInPanel } from "@/components/auth/sign-in-panel";
import { TicketListTable } from "@/components/tickets/ticket-list-table";
import { canManageTicketUpdate, canViewOutgoingTickets, getOutgoingTicketWhere } from "@/lib/permissions";
import { getLeaveManagerStatusSummary } from "@/lib/leave";
import { getHedefSureOzeti } from "@/lib/hedef-sure";
import { getPrimaryServiceTargetSummary, getTicketServiceTargetSummaries } from "@/lib/service-targets";
import { buildApprovalProgress } from "@/lib/approval-chain";
import { getGlobalAppSettings } from "@/lib/app-settings";
import type { Prisma } from "@prisma/client";
import { TicketAssignmentMode, TicketEventVisibility } from "@prisma/client";
import { PageShell } from "@/components/ui/page-shell";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
const REQUESTER_REOPEN_WINDOW_DAYS = 7;
const REQUESTER_DELETE_WINDOW_HOURS = 8;
const OUTGOING_TICKETS_PAGE_SIZE = 50;

const requesterVisibleTimelineEventTypes = REQUESTER_VISIBLE_EVENT_TYPES;

export default async function TicketsPage({
  searchParams,
}: {
  searchParams?: Promise<{ ticket?: string; filter?: string; page?: string }>;
}) {
  const currentUser = await getCurrentUser();
  const resolvedSearchParams = await searchParams;
  const selectedTicketId = resolvedSearchParams?.ticket ?? null;
  const filterValue = getOutgoingFilterValue(resolvedSearchParams?.filter);
  const currentPage = Math.max(1, Number.parseInt(resolvedSearchParams?.page ?? "1", 10) || 1);

  if (!currentUser) {
    return <SignInPanel />;
  }

  const user = currentUser;

  if (!canViewOutgoingTickets(user.role)) {
    return <div className="text-sm text-muted-foreground">Bu alana erişim yetkiniz yok.</div>;
  }

  const globalSettings = await getGlobalAppSettings();

  const outgoingWhere = {
    ...getOutgoingTicketWhere({
      role: user.role,
      actorId: user.id,
      managedUnitId: user.managedUnit?.id ?? null,
    }),
    parentTicketId: null,
  } satisfies Prisma.TicketWhereInput;

  const [tickets, totalTicketCount] = await Promise.all([
    prisma.ticket.findMany({
      where: outgoingWhere,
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
        managedDocument: {
          select: {
            id: true,
            documentNo: true,
            title: true,
            templateLabel: true,
          },
        },
        documentLinks: {
          select: {
            relationType: true,
            document: {
              select: {
                id: true,
                documentNo: true,
                title: true,
                templateLabel: true,
              },
            },
          },
          orderBy: [{ createdAt: "asc" }],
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
        childTickets: {
          select: {
            status: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (currentPage - 1) * OUTGOING_TICKETS_PAGE_SIZE,
      take: OUTGOING_TICKETS_PAGE_SIZE,
    }),
    prisma.ticket.count({ where: outgoingWhere }),
  ]);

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
          managedDocument: {
            select: {
              id: true,
              documentNo: true,
              title: true,
              templateLabel: true,
            },
          },
          documentLinks: {
            select: {
              relationType: true,
              document: {
                select: {
                  id: true,
                  documentNo: true,
                  title: true,
                  templateLabel: true,
                },
              },
            },
            orderBy: [{ createdAt: "asc" }],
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
          childTickets: {
            select: {
              status: true,
            },
          },
          attachments: {
            select: {
              id: true,
              name: true,
              sizeBytes: true,
              createdAt: true,
            },
            orderBy: [{ createdAt: "desc" }],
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
      managedDocument: {
        select: {
          id: true;
          documentNo: true;
          title: true;
          templateLabel: true;
        };
      };
      documentLinks: {
        select: {
          relationType: true;
          document: {
            select: {
              id: true;
              documentNo: true;
              title: true;
              templateLabel: true;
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
      childTickets: {
        select: {
          status: true;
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
      attachments: {
        select: {
          id: true;
          name: true;
          sizeBytes: true;
          createdAt: true;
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
        .filter((event) => requesterVisibleTimelineEventTypes.has(event.type as never) && event.visibility === TicketEventVisibility.PUBLIC)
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
      attachments: ticket.attachments.map((attachment) => ({
        id: attachment.id,
        name: attachment.name,
        sizeLabel: `${(attachment.sizeBytes / (1024 * 1024)).toFixed(2)} MB`,
        createdAt: new Intl.DateTimeFormat("tr-TR", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }).format(attachment.createdAt),
      })),
    };
  }

  const selectedTicketData =
    selectedTicket && selectedTicket.id
      ? buildSelectedTicketData(selectedTicket)
      : null;
  const ticketRowsSource = selectedTicket && !tickets.some((ticket) => ticket.id === selectedTicket.id)
    ? [selectedTicket, ...tickets]
    : tickets;

  function canRequesterReopenTicket(ticket: { status: string; updatedAt: Date }) {
    if (ticket.status !== "CLOSED") {
      return false;
    }

    const deadline = new Date(ticket.updatedAt);
    deadline.setDate(deadline.getDate() + REQUESTER_REOPEN_WINDOW_DAYS);
    return new Date() <= deadline;
  }

  function canRequesterWithdrawTicket(ticket: { status: string }) {
    return ticket.status === "NEW" || ticket.status === "ON_APPROVAL";
  }

  function canRequesterDeleteTicket(ticket: { status: string; createdAt: Date; childTickets: Array<{ status: string }> }) {
    if (ticket.status !== "REJECTED") {
      return false;
    }

    if (ticket.childTickets.some((child) => child.status !== "REJECTED" && child.status !== "CLOSED")) {
      return false;
    }

    const deadline = new Date(ticket.createdAt);
    deadline.setHours(deadline.getHours() + REQUESTER_DELETE_WINDOW_HOURS);
    return new Date() <= deadline;
  }

  return (
    <PageShell size="wide">
      <TicketListTable
        title="Açtığım kayıtlar"
        rows={ticketRowsSource.map((ticket) => ({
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
          relatedDocument: ticket.managedDocument
            ? {
                id: ticket.managedDocument.id,
                documentNo: ticket.managedDocument.documentNo,
                title: ticket.managedDocument.title,
                templateLabel: ticket.managedDocument.templateLabel,
              }
            : null,
          relatedDocuments: buildRelatedDocuments(ticket.managedDocument, ticket.documentLinks),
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
          attachments: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.attachments : [],
          updates: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.updates : [],
          timeline: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.timeline : [],
          canReopen: canRequesterReopenTicket(ticket),
          canWithdraw: canRequesterWithdrawTicket(ticket),
          canDelete: canRequesterDeleteTicket(ticket),
        }))}
        emptyMessage="Henüz kayıt açmadınız."
        assigneeLabel="Şu an sorumlu"
        basePath="/tickets"
        selectedTicketId={selectedTicketId}
        variant="outgoing"
        filterValue={filterValue}
      />
      {!selectedTicketId ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card/80 px-4 py-3">
          <p className="text-sm text-muted-foreground">
            Sayfa {currentPage} / {Math.max(1, Math.ceil(totalTicketCount / OUTGOING_TICKETS_PAGE_SIZE))} • Toplam {totalTicketCount} kayıt
          </p>
          <div className="flex items-center gap-2">
            <Link href={buildOutgoingBasePath(filterValue, Math.max(1, currentPage - 1))} aria-disabled={currentPage <= 1}>
              <Button type="button" variant="outline" disabled={currentPage <= 1}>Önceki</Button>
            </Link>
            <Link
              href={buildOutgoingBasePath(
                filterValue,
                Math.min(Math.max(1, Math.ceil(totalTicketCount / OUTGOING_TICKETS_PAGE_SIZE)), currentPage + 1),
              )}
              aria-disabled={currentPage >= Math.max(1, Math.ceil(totalTicketCount / OUTGOING_TICKETS_PAGE_SIZE))}
            >
              <Button
                type="button"
                variant="outline"
                disabled={currentPage >= Math.max(1, Math.ceil(totalTicketCount / OUTGOING_TICKETS_PAGE_SIZE))}
              >
                Sonraki
              </Button>
            </Link>
          </div>
        </div>
      ) : null}
    </PageShell>
  );
}

type OutgoingFilterValue = "ALL" | "NEW" | "ON_APPROVAL" | "IN_PROGRESS" | "WAITING" | "RESOLVED" | "CLOSED" | "REJECTED";

function buildOutgoingBasePath(filter: OutgoingFilterValue, page: number) {
  const params = new URLSearchParams();

  if (filter !== "ALL") {
    params.set("filter", filter);
  }

  if (page > 1) {
    params.set("page", String(page));
  }

  const query = params.toString();
  return query ? `/tickets?${query}` : "/tickets";
}

function getOutgoingFilterValue(value?: string): OutgoingFilterValue {
  switch (value) {
    case "NEW":
    case "ON_APPROVAL":
    case "IN_PROGRESS":
    case "WAITING":
    case "RESOLVED":
    case "CLOSED":
    case "REJECTED":
      return value;
    default:
      return "ALL";
  }
}

function buildRelatedDocuments(
  managedDocument: { id: string; documentNo: string; title: string; templateLabel: string } | null | undefined,
  documentLinks: Array<{
    relationType: string;
    document: {
      id: string;
      documentNo: string;
      title: string;
      templateLabel: string;
    };
  }>,
) {
  const documents = documentLinks.map((link) => ({
    id: link.document.id,
    documentNo: link.document.documentNo,
    title: link.document.title,
    templateLabel: link.document.templateLabel,
    relationType: link.relationType,
  }));

  if (managedDocument && !documents.some((document) => document.id === managedDocument.id)) {
    documents.unshift({
      id: managedDocument.id,
      documentNo: managedDocument.documentNo,
      title: managedDocument.title,
      templateLabel: managedDocument.templateLabel,
      relationType: "PRIMARY",
    });
  }

  return documents;
}
