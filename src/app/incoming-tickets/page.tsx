import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { formatIntakeEntries } from "@/lib/ticket-display-utils";
import { SignInPanel } from "@/components/auth/sign-in-panel";
import { AssignedTicketsPanel } from "@/components/tickets/admin-queue-panel";
import { canManageTicketUpdate, canViewIncomingTickets, getIncomingTicketWhere, isDirectorRole } from "@/lib/permissions";
import {
  RequestClass,
  TicketAssignmentMode,
  TicketBusinessStatus,
  TicketStatus,
  UserRole,
} from "@prisma/client";
import { getLeaveManagerStatusSummary } from "@/lib/leave";
import { getHedefSureOzeti } from "@/lib/hedef-sure";
import { getPrimaryServiceTargetSummary, getTicketServiceTargetSummaries } from "@/lib/service-targets";
import { buildApprovalProgress } from "@/lib/approval-chain";
import { getOwnershipCooldownState, TICKET_OWNERSHIP_COOLDOWN_MINUTES } from "@/lib/ticket-ownership";
import { getArventoSettings } from "@/lib/arvento";
import { getGlobalAppSettings } from "@/lib/app-settings";
import type { Prisma } from "@prisma/client";
import type { IncomingTicketFilterValue } from "@/components/tickets/incoming-ticket-filter";
import type { TicketOperationOption } from "@/lib/ticket-operation-options";
import { PageShell } from "@/components/ui/page-shell";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
const INCOMING_TICKETS_PAGE_SIZE = 50;

export default async function IncomingTicketsPage({
  searchParams,
}: {
  searchParams?: Promise<{ ticket?: string; filter?: string; page?: string }>;
}) {
  const currentUser = await getCurrentUser();
  const resolvedSearchParams = await searchParams;
  const selectedTicketId = resolvedSearchParams?.ticket ?? null;
  const incomingFilter = getIncomingFilterValue(resolvedSearchParams?.filter);
  const currentPage = Math.max(1, Number.parseInt(resolvedSearchParams?.page ?? "1", 10) || 1);

  if (!currentUser) {
    return <SignInPanel />;
  }

  const user = currentUser;

  if (!canViewIncomingTickets(user.role)) {
    return <div className="text-sm text-muted-foreground">Bu alana erişim yetkiniz yok.</div>;
  }

  const globalSettings = await getGlobalAppSettings();
  const arventoSettings = await getArventoSettings();
  const arventoAvailable = Boolean(
    arventoSettings &&
      arventoSettings.apiUrl.trim() &&
      arventoSettings.username.trim() &&
      arventoSettings.pin1.trim() &&
      arventoSettings.pin2.trim()
  );
  const arventoMessage = arventoAvailable
    ? null
    : "Araç listesi henüz hazır değil. Entegrasyonlar ekranından Arvento ayarlarını tamamlayın.";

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

  const incomingWhere = {
    AND: [
      getIncomingTicketWhere({
        role: user.role,
        actorId: user.id,
        managedUnitId: user.managedUnit?.id ?? null,
        actorUnitId: user.unit?.id ?? null,
      }),
      getIncomingFilterWhere(incomingFilter),
    ],
  } satisfies Prisma.TicketWhereInput;

  const [tickets, totalTicketCount] = await Promise.all([
    prisma.ticket.findMany({
      where: incomingWhere,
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
      skip: (currentPage - 1) * INCOMING_TICKETS_PAGE_SIZE,
      take: INCOMING_TICKETS_PAGE_SIZE,
    }),
    prisma.ticket.count({ where: incomingWhere }),
  ]);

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
          ...incomingWhere,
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
          materials: {
            include: {
              addedBy: {
                select: {
                  fullName: true,
                },
              },
            },
            orderBy: [{ createdAt: "desc" }],
          },
          vehicleUsage: {
            select: {
              id: true,
              vehicleUsed: true,
              arventoNode: true,
              arventoVehicleLabel: true,
              usageDate: true,
              entryAt: true,
              exitAt: true,
              vehicleStatusLastSeenAt: true,
              note: true,
              createdAt: true,
              updatedAt: true,
            },
          },
          attachments: {
            orderBy: [{ createdAt: "desc" }],
            select: {
              id: true,
              name: true,
              sizeBytes: true,
              createdAt: true,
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
      materials: {
        include: {
          addedBy: {
            select: {
              fullName: true;
            };
          };
        };
      };
      vehicleUsage: {
        select: {
          id: true;
          vehicleUsed: true;
          arventoNode: true;
          arventoVehicleLabel: true;
          usageDate: true;
          entryAt: true;
          exitAt: true;
          vehicleStatusLastSeenAt: true;
          note: true;
          createdAt: true;
          updatedAt: true;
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
      materials: ticket.materials.map((material) => ({
        id: material.id,
        name: material.name,
        category: material.category,
        quantity: material.quantity.toString(),
        unit: material.unit,
        note: material.note,
        addedByName: material.addedBy.fullName,
        createdAt: new Intl.DateTimeFormat("tr-TR", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }).format(material.createdAt),
      })),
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
      vehicleUsage: ticket.vehicleUsage
        ? {
            id: ticket.vehicleUsage.id,
            vehicleUsed: ticket.vehicleUsage.vehicleUsed,
            arventoNode: ticket.vehicleUsage.arventoNode,
            arventoVehicleLabel: ticket.vehicleUsage.arventoVehicleLabel,
            usageDate: ticket.vehicleUsage.usageDate
              ? ticket.vehicleUsage.usageDate.toISOString().slice(0, 10)
              : null,
            entryAt: ticket.vehicleUsage.entryAt ? ticket.vehicleUsage.entryAt.toISOString() : null,
            exitAt: ticket.vehicleUsage.exitAt ? ticket.vehicleUsage.exitAt.toISOString() : null,
            vehicleStatusLastSeenAt: ticket.vehicleUsage.vehicleStatusLastSeenAt
              ? ticket.vehicleUsage.vehicleStatusLastSeenAt.toISOString()
              : null,
            note: ticket.vehicleUsage.note,
            createdAt: ticket.vehicleUsage.createdAt.toISOString(),
            updatedAt: ticket.vehicleUsage.updatedAt.toISOString(),
          }
        : null,
      canManageMaterials: isDirector || ticket.assigneeId === user.id,
      canManageVehicleUsage: isDirector || ticket.assigneeId === user.id,
      arventoAvailable,
      arventoMessage,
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

  const ticketRowsSource = selectedTicket && !tickets.some((ticket) => ticket.id === selectedTicket.id)
    ? [selectedTicket, ...tickets]
    : tickets;

  const baseRows = ticketRowsSource.map((ticket) => {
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
    relatedDocument: ticket.managedDocument
      ? {
          id: ticket.managedDocument.id,
          documentNo: ticket.managedDocument.documentNo,
          title: ticket.managedDocument.title,
          templateLabel: ticket.managedDocument.templateLabel,
        }
      : null,
    relatedDocuments: buildRelatedDocuments(ticket.managedDocument, ticket.documentLinks),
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
    canApprove:
      ticket.status === TicketStatus.ON_APPROVAL &&
      ticket.assigneeId === user.id &&
      ticket.issueTemplate?.requestClass !== RequestClass.INCIDENT,
    canClaim:
      ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE &&
      ticket.status !== "CLOSED" &&
      !ticket.assigneeId &&
      (ticket.targetUnitId === user.unit?.id || isDirectorRole(user.role)),
    canRelease:
      ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE &&
      ticket.status !== "CLOSED" &&
      (ticket.assigneeId === user.id || isDirectorRole(user.role)),
    canAssign:
      ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE &&
      ticket.status !== "CLOSED" &&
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
    materials: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.materials : [],
    attachments: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.attachments : [],
    vehicleUsage: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.vehicleUsage : null,
    canManageMaterials: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.canManageMaterials : false,
    canManageVehicleUsage: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.canManageVehicleUsage : false,
    arventoAvailable,
    arventoMessage,
    parentTicketId: ticket.parentTicketId,
    ownershipCooldownActive: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.ownershipCooldownActive : false,
    ownershipCooldownMessage: selectedTicketData && selectedTicket?.id === ticket.id ? selectedTicketData.ownershipCooldownMessage : null,
  };
  });
  const filteredRows = filterIncomingRows(baseRows, incomingFilter);
  const recentRows = (rows: typeof baseRows) => rows.slice(0, 5);
  const incomingBasePath = buildIncomingBasePath(incomingFilter, currentPage);
  const totalPages = Math.max(1, Math.ceil(totalTicketCount / INCOMING_TICKETS_PAGE_SIZE));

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

  return (
    <PageShell size="wide">
      <AssignedTicketsPanel
        title={user.role === UserRole.UNIT_MANAGER ? "Görevler ve onaylar" : "Görevlerim"}
        tickets={baseRows}
        sections={sections}
        emptyMessage="Bu kapsamda talep yok."
        basePath={incomingBasePath}
        selectedTicketId={selectedTicketId}
        showItActions
        showApprovalActions
        variant="incoming"
        incomingFilterValue={incomingFilter}
      />
      {!selectedTicketId ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card/80 px-4 py-3">
          <p className="text-sm text-muted-foreground">
            Sayfa {currentPage} / {totalPages} • Toplam {totalTicketCount} kayıt
          </p>
          <div className="flex items-center gap-2">
            <Link href={buildIncomingBasePath(incomingFilter, Math.max(1, currentPage - 1))} aria-disabled={currentPage <= 1}>
              <Button type="button" variant="outline" disabled={currentPage <= 1}>Önceki</Button>
            </Link>
            <Link href={buildIncomingBasePath(incomingFilter, Math.min(totalPages, currentPage + 1))} aria-disabled={currentPage >= totalPages}>
              <Button type="button" variant="outline" disabled={currentPage >= totalPages}>Sonraki</Button>
            </Link>
          </div>
        </div>
      ) : null}
    </PageShell>
  );
}

function buildIncomingBasePath(filter: IncomingTicketFilterValue, page: number) {
  const params = new URLSearchParams();

  if (filter !== "OPEN") {
    params.set("filter", filter);
  }

  if (page > 1) {
    params.set("page", String(page));
  }

  const query = params.toString();
  return query ? `/incoming-tickets?${query}` : "/incoming-tickets";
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

function getIncomingFilterWhere(filter: IncomingTicketFilterValue): Prisma.TicketWhereInput {
  if (filter === "ALL") {
    return {};
  }

  if (filter === "OPEN") {
    return {
      status: {
        notIn: ["RESOLVED", "CLOSED", "REJECTED"],
      },
    };
  }

  return {
    status: filter,
  };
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
