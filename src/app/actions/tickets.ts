"use server";

import { after } from "next/server";
import { LeaveDuration, LeaveGateStatus, LeaveType, MaterialCategory, Prisma, RequestClass, TicketAssignmentMode, TicketBusinessStatus, TicketEventVisibility, TicketPriority, TicketRequestModel, TicketStatus, UserRole } from "@prisma/client";
import Holidays from "date-holidays";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthSession } from "@/lib/auth-options";
import { getArventoSettings, getArventoVehicleStatus } from "@/lib/arvento";
import { getGlobalAppSettings } from "@/lib/app-settings";
import { FILE_UPLOAD } from "@/lib/app-constants";
import { requestClassLabels } from "@/lib/workflow";
import { buildApprovalChain, resolveEffectiveApprovalChain } from "@/lib/approval-chain";
import { canViewGateBoard } from "@/lib/permissions";
import { formatTicketOperationNote } from "@/lib/ticket-operation-options";
import {
  activateNextPendingTicketStep,
  cancelRemainingTicketSteps,
  completeActiveTicketStep,
  reassignActiveTicketWork,
  reopenTicketWorkStep,
} from "@/lib/process-flow";
import { sendTicketCreatedNotification } from "@/lib/ticket-notifications";
import { createUserNotifications } from "@/lib/user-notifications";
import { getOwnershipCooldownState, TICKET_OWNERSHIP_COOLDOWN_MINUTES } from "@/lib/ticket-ownership";
import { initializeTicketWorkflowRuntime } from "@/lib/workflow-runtime";
import { extractAssessmentAnswers, submitAssessmentAnswers } from "@/lib/workflow-runtime/assessment-service";
import { releaseDependentTasksForProcessStep } from "@/lib/workflow-runtime/dependency-service";
import { activateWorkflowTransitions } from "@/lib/workflow-runtime/transition-service";
import { createOperationalNotifications, getStatusLabel, notifyTicketParticipants, resolveOperationTypeLabel, revalidateTicketPages } from "@/lib/ticket-action-support";
import { allocateTicketNoFromTx, extractIntakeData, getAssignmentMode, getDefaultTicketPriority } from "@/lib/ticket-intake";
import {
  cancelTicketServiceTargets,
  createTicketServiceTargets,
  markTicketFirstResponseTarget,
  markTicketResolutionTarget,
  pauseTicketServiceTargets,
  resumeTicketServiceTargets,
} from "@/lib/service-targets";

const createTicketSchema = z
  .object({
    requesterId: z.string().uuid("Geçerli bir kullanıcı seçin."),
    targetUnitId: z.string().trim().min(1, "Geçerli bir departman seçin.").optional().or(z.literal("")),
    targetAssigneeId: z.string().uuid("Geçerli bir kullanıcı seçin.").optional().or(z.literal("")),
    issueGroupId: z.coerce.number().int().positive("Sorun grubu seçin."),
    issueTemplateId: z.coerce.number().int().positive("Sorun tipi seçin."),
    customIssueText: z.string().trim().max(160).optional(),
    description: z.string().trim().max(1000).optional(),
    priority: z.nativeEnum(TicketPriority).default(TicketPriority.MEDIUM),
    leaveType: z.nativeEnum(LeaveType).optional(),
    leaveDuration: z.nativeEnum(LeaveDuration).optional(),
    leaveStartDate: z.string().trim().optional(),
    leaveEndDate: z.string().trim().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.issueTemplateId === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Sorun tipi seçin.",
        path: ["issueTemplateId"],
      });
    }
  });

export type TicketActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

const TICKET_REOPEN_WINDOW_DAYS = 7;
const REQUESTER_DELETE_WINDOW_HOURS = 8;
const MAX_TICKET_ATTACHMENTS = 5;
const holidayCalendar = new Holidays("TR");
const ticketMaterialSchema = z.object({
  name: z.string().trim().min(2, "Malzeme adı zorunlu.").max(120, "Malzeme adı çok uzun."),
  category: z.nativeEnum(MaterialCategory, { message: "Malzeme kategorisi seçin." }),
  quantity: z.coerce.number().positive("Miktar sıfırdan büyük olmalı.").max(999999, "Miktar çok büyük."),
  unit: z.string().trim().min(1, "Birim zorunlu.").max(32, "Birim çok uzun."),
  note: z.string().trim().max(500, "Açıklama çok uzun.").optional().or(z.literal("")),
});

const ticketVehicleUsageSchema = z.object({
  vehicleUsed: z.string().optional(),
  arventoNode: z.string().trim().optional().or(z.literal("")),
  arventoVehicleLabel: z.string().trim().optional().or(z.literal("")),
  entryAt: z.string().trim().optional().or(z.literal("")),
  exitAt: z.string().trim().optional().or(z.literal("")),
  note: z.string().trim().max(500, "Açıklama çok uzun.").optional().or(z.literal("")),
});

function canCreateTicketForOthers(role: UserRole) {
  return role === UserRole.DIRECTOR || role === UserRole.UNIT_MANAGER || role === UserRole.MANAGER;
}

function getRequesterScopeWhere(actor: { id: string; role: UserRole; unitId?: string | null }) {
  if (actor.role === UserRole.DIRECTOR) {
    return { isActive: true };
  }

  if (actor.role === UserRole.UNIT_MANAGER && actor.unitId) {
    return {
      isActive: true,
      OR: [{ id: actor.id }, { unitId: actor.unitId }],
    };
  }

  if (actor.role === UserRole.MANAGER) {
    return {
      isActive: true,
      OR: [{ id: actor.id }, { supervisorId: actor.id }],
    };
  }

  return {
    isActive: true,
    id: actor.id,
  };
}

function getActiveAttachmentUploads(formData: FormData) {
  return formData
    .getAll("attachments")
    .filter((value): value is File => value instanceof File && value.size > 0);
}

function isWeekend(date: Date) {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

function isOfficialHoliday(date: Date) {
  return Boolean(holidayCalendar.isHoliday(date));
}

function enumerateDateRange(startDate: Date, endDate: Date) {
  const dates: Date[] = [];
  const cursor = new Date(startDate);

  while (cursor <= endDate) {
    dates.push(new Date(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
}

function getReopenDeadline(closedAt: Date) {
  const deadline = new Date(closedAt);
  deadline.setDate(deadline.getDate() + TICKET_REOPEN_WINDOW_DAYS);
  return deadline;
}

function getRequesterDeleteDeadline(createdAt: Date) {
  const deadline = new Date(createdAt);
  deadline.setHours(deadline.getHours() + REQUESTER_DELETE_WINDOW_HOURS);
  return deadline;
}

export async function createTicketAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  const session = await getAuthSession();
  const sessionUserId = session?.user?.id;

  if (!sessionUserId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const actor = await prisma.user.findUnique({
    where: { id: sessionUserId },
    select: {
      id: true,
      fullName: true,
      role: true,
      unitId: true,
      isActive: true,
    },
  });

  if (!actor || !actor.isActive) {
    return {
      status: "error",
      message: "Bu işlem için yetkiniz yok.",
    };
  }

  const requestedRequesterId = (formData.get("requesterId") as string | null)?.trim() || sessionUserId;

  const payload = createTicketSchema.safeParse({
    requesterId: requestedRequesterId,
    targetUnitId: formData.get("targetUnitId"),
    targetAssigneeId: formData.get("targetAssigneeId"),
    issueGroupId: formData.get("issueGroupId"),
    issueTemplateId: formData.get("issueTemplateId"),
    customIssueText: formData.get("customIssueText") || undefined,
    description: formData.get("description") || undefined,
    priority: getDefaultTicketPriority(formData.get("priority")),
    leaveType: formData.get("leaveType") || undefined,
    leaveDuration: formData.get("leaveDuration") || undefined,
    leaveStartDate: formData.get("leaveStartDate") || undefined,
    leaveEndDate: formData.get("leaveEndDate") || undefined,
  });

  if (!payload.success) {
    return {
      status: "error",
      message: payload.error.issues[0]?.message ?? "Form eksik veya hatalı.",
    };
  }

  const canCreateForOthers = canCreateTicketForOthers(actor.role);
  if (payload.data.requesterId !== actor.id && !canCreateForOthers) {
    return {
      status: "error",
      message: "Başka kullanıcı adına talep açma yetkiniz yok.",
    };
  }

  const scopedRequester = await prisma.user.findFirst({
    where: {
      id: payload.data.requesterId,
      ...getRequesterScopeWhere(actor),
    },
    select: { id: true },
  });

  if (!scopedRequester) {
    return {
      status: "error",
      message: "Seçilen kullanıcı adına talep açma yetkiniz yok.",
    };
  }

  // Get requester with reporting info
  const requester = await prisma.user.findUnique({
    where: { id: payload.data.requesterId },
    select: {
      id: true,
      fullName: true,
      email: true,
      supervisorId: true,
      role: true,
      unit: {
        select: {
          id: true,
          name: true,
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
        include: {
          approver: {
            select: {
              fullName: true,
            },
          },
        },
      },
    },
  });

  if (!requester) {
    return {
      status: "error",
      message: "Kullanıcı bulunamadı.",
    };
  }

  // Get the issue template to check if custom issue is needed
  const template = await prisma.issueTemplate.findUnique({
    where: { id: payload.data.issueTemplateId },
    include: {
      defaultUnit: {
        select: {
          id: true,
          name: true,
          managerId: true,
          members: {
            where: { isActive: true },
            select: { id: true },
          },
        },
      },
      approvalSteps: {
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  if (!template) {
    return {
      status: "error",
      message: "Seçilen sorun tipi bulunamadı.",
    };
  }

    const requiresCustomIssue = template.slug.endsWith("diger");
    const isLeaveRequest = template.slug === "izin-talebi";
    const defaultTargetUnitId = template.defaultUnitId ?? null;
    const normalizedTargetAssigneeId =
      !isLeaveRequest && template.requestClass === RequestClass.TASK
        ? payload.data.targetAssigneeId || null
        : null;
    const effectiveTargetUnitId = isLeaveRequest ? null : payload.data.targetUnitId || defaultTargetUnitId;
    const requiresTargetUnit =
      (template.requestClass === "REQUEST" || template.requestClass === "TASK") &&
      !defaultTargetUnitId;
    const { intakeData, errorMessage: intakeError } = extractIntakeData(formData, template.intakeSchemaJson);
    const attachmentUploads = getActiveAttachmentUploads(formData);

    if (intakeError) {
      return {
        status: "error",
        message: intakeError,
      };
    }

    if (attachmentUploads.length > MAX_TICKET_ATTACHMENTS) {
      return {
        status: "error",
        message: `En fazla ${MAX_TICKET_ATTACHMENTS} dosya ekleyebilirsiniz.`,
      };
    }

    for (const upload of attachmentUploads) {
      if (upload.size > FILE_UPLOAD.MAX_PDF_SIZE) {
        return {
          status: "error",
          message: `${upload.name} için dosya boyutu sınırı aşıldı.`,
        };
      }
    }

  let leaveRequestData:
    | {
        leaveType: LeaveType;
        leaveDuration: LeaveDuration;
        startDate: Date;
        endDate: Date;
        totalDays: Prisma.Decimal;
      }
    | null = null;

  if (isLeaveRequest) {
    if (!payload.data.leaveType || !payload.data.leaveDuration || !payload.data.leaveStartDate || !payload.data.leaveEndDate) {
      return {
        status: "error",
        message: "İzin türü ve tarih aralığı zorunlu.",
      };
    }

    const startDate = new Date(`${payload.data.leaveStartDate}T00:00:00`);
    const endDate = new Date(`${payload.data.leaveEndDate}T00:00:00`);

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      return {
        status: "error",
        message: "İzin tarihleri geçersiz.",
      };
    }

    if (endDate < startDate) {
      return {
        status: "error",
        message: "Bitiş tarihi başlangıç tarihinden önce olamaz.",
      };
    }

    const dayCount = Math.floor((endDate.getTime() - startDate.getTime()) / 86400000) + 1;
    const businessDates = enumerateDateRange(startDate, endDate).filter((date) => !isWeekend(date) && !isOfficialHoliday(date));

    if (payload.data.leaveDuration === LeaveDuration.HALF_DAY && dayCount !== 1) {
      return {
        status: "error",
        message: "Yarım gün izin yalnızca tek gün için seçilebilir.",
      };
    }

    if (payload.data.leaveDuration === LeaveDuration.HALF_DAY && businessDates.length !== 1) {
      return {
        status: "error",
        message: "Yarım gün izin hafta sonu veya resmi tatil gününe açılamaz.",
      };
    }

    if (payload.data.leaveDuration === LeaveDuration.FULL_DAY && businessDates.length === 0) {
      return {
        status: "error",
        message: "Seçilen aralıkta izin hesabına dahil edilebilecek çalışma günü yok.",
      };
    }

    const totalDays = payload.data.leaveDuration === LeaveDuration.HALF_DAY ? 0.5 : businessDates.length;

    leaveRequestData = {
      leaveType: payload.data.leaveType,
      leaveDuration: payload.data.leaveDuration,
      startDate,
      endDate,
      totalDays: new Prisma.Decimal(totalDays),
    };
  }

  if (!isLeaveRequest && requiresTargetUnit && !payload.data.targetUnitId) {
    return {
      status: "error",
      message: "Hedef departman seçin.",
    };
  }

  if (requiresCustomIssue && !payload.data.customIssueText) {
    return {
      status: "error",
      message: "Diğer seçeneği için kısa sorun başlığı girin.",
    };
  }

  const title = requiresCustomIssue ? payload.data.customIssueText ?? template.title : template.title;

  const targetUnit = !isLeaveRequest
    ? (effectiveTargetUnitId && template.defaultUnit?.id === effectiveTargetUnitId
        ? template.defaultUnit
        : effectiveTargetUnitId
          ? await prisma.unit.findUnique({
              where: { id: effectiveTargetUnitId },
              include: {
                members: {
                  where: { isActive: true },
                  select: { id: true },
                },
              },
            })
          : null)
    : null;

  if (!isLeaveRequest && effectiveTargetUnitId && !targetUnit) {
    return {
      status: "error",
      message: "Seçilen departman bulunamadı.",
    };
  }

  if (
    !isLeaveRequest &&
    normalizedTargetAssigneeId &&
    !targetUnit?.members.some((member) => member.id === normalizedTargetAssigneeId)
  ) {
    return {
      status: "error",
      message: "Seçilen kullanıcı hedef departmanda bulunmuyor.",
    };
  }

  const globalSettings = await getGlobalAppSettings();

  const [hrUnit, fallbackWorker] = await Promise.all([
    isLeaveRequest
      ? prisma.unit.findFirst({
          where: globalSettings?.hrUnitId ? { id: globalSettings.hrUnitId } : {
            OR: [
              { name: { contains: "insan kaynak", mode: "insensitive" } },
              { name: { contains: "ik", mode: "insensitive" } },
            ],
          },
          include: {
            manager: {
              select: {
                id: true,
                fullName: true,
                email: true,
                isActive: true,
              },
            },
          },
          orderBy: { name: "asc" },
        })
      : Promise.resolve(null),
    prisma.user.findFirst({
      where: {
        isActive: true,
        OR: [
          ...(globalSettings?.fallbackAssigneeId ? [{ id: globalSettings.fallbackAssigneeId }] : []),
          {
            role: {
              in: [UserRole.DIRECTOR, UserRole.UNIT_MANAGER, UserRole.MANAGER],
            },
          },
        ],
      },
      orderBy: [{ createdAt: "asc" }],
    }),
  ]);

  if (isLeaveRequest && !hrUnit) {
    return {
      status: "error",
      message: "İzin talebi için İnsan Kaynakları departmanı tanımlı değil.",
    };
  }

  const approvalChain = buildApprovalChain({
    requesterId: requester.id,
    requesterRole: requester.role,
    unitManagerId: requester.unit?.managerId ?? null,
    unitManagerName: requester.unit?.manager?.fullName ?? null,
    managerApproverId: requester.unit?.managerApproverId ?? null,
    managerApproverName: requester.unit?.managerApprover?.fullName ?? null,
    directorApproverId: globalSettings?.directorApproverId ?? null,
    directorApproverName: globalSettings?.directorApprover?.fullName ?? null,
    approvalLines: requester.approvalLines.map((line) => ({
      role: line.role,
      approverId: line.approverId,
      approverName: line.approver.fullName,
    })),
    skipUnitManager: requester.role === UserRole.UNIT_MANAGER,
  });
  const assignmentMode = getAssignmentMode({
    isLeaveRequest,
    targetUnitId: isLeaveRequest ? hrUnit?.id ?? null : effectiveTargetUnitId,
    targetAssigneeId: normalizedTargetAssigneeId,
  });
  const directTargetAssigneeId = isLeaveRequest
    ? null
    : normalizedTargetAssigneeId || template.defaultAssigneeId || null;
  const targetAssigneeId =
    assignmentMode === TicketAssignmentMode.DIRECT
      ? directTargetAssigneeId || targetUnit?.managerId || fallbackWorker?.id || null
      : null;
  const templateAllowsApproval = template.requiresApproval && template.requestClass !== RequestClass.INCIDENT;
  const effectiveApprovalChain = templateAllowsApproval
    ? resolveEffectiveApprovalChain({
        availableChain: approvalChain,
        configuredRoles: template.approvalSteps.map((step) => step.role),
        approvalLevels: template.approvalLevels,
        templateSlug: template.slug,
      })
    : [];
  const requiresApproval = effectiveApprovalChain.length > 0;
  const initialStatus = requiresApproval ? TicketStatus.ON_APPROVAL : TicketStatus.NEW;
  const finalAssigneeId = requiresApproval ? effectiveApprovalChain[0]?.approverId ?? null : targetAssigneeId;
  const finalAssignee = finalAssigneeId
    ? await prisma.user.findUnique({
        where: { id: finalAssigneeId },
        select: {
          id: true,
          fullName: true,
          email: true,
          isActive: true,
        },
      })
    : null;

  let ticketNoForMessage = "";
  const leaveSummary = leaveRequestData
    ? [
        `İzin Türü: ${leaveRequestData.leaveType}`,
        `Başlangıç: ${payload.data.leaveStartDate}`,
        `Bitiş: ${payload.data.leaveEndDate}`,
        `Süre: ${leaveRequestData.leaveDuration === LeaveDuration.HALF_DAY ? "Yarım gün" : `${leaveRequestData.totalDays.toString()} gün`}`,
      ].join("\n")
    : null;
  const normalizedDescription = leaveSummary
    ? `${leaveSummary}${payload.data.description ? `\n\nAçıklama: ${payload.data.description}` : ""}`
    : payload.data.description;

  try {
    await prisma.$transaction(async (tx) => {
      const ticketNo = await allocateTicketNoFromTx(tx);
      ticketNoForMessage = ticketNo;
      const createdTicket = await tx.ticket.create({
      data: {
        ticketNo,
        title,
        requesterId: payload.data.requesterId,
        originalRequesterId: actor.id,
        assigneeId: finalAssigneeId,
        targetAssigneeId,
        targetUnitId: isLeaveRequest ? hrUnit?.id ?? null : effectiveTargetUnitId,
        issueGroupId: payload.data.issueGroupId,
        issueTemplateId: payload.data.issueTemplateId,
        customIssueText: requiresCustomIssue ? payload.data.customIssueText : null,
        description: normalizedDescription,
        intakeDataJson: intakeData ?? Prisma.JsonNull,
        priority: payload.data.priority,
        status: initialStatus,
        assignmentMode,
        source: template.requestClass,
        approvalLevelCurrent: requiresApproval ? 1 : 0,
        approvalLevelRequired: effectiveApprovalChain.length,
        leaveRequest: leaveRequestData
          ? {
              create: {
                leaveType: leaveRequestData.leaveType,
                startDate: leaveRequestData.startDate,
                endDate: leaveRequestData.endDate,
                duration: leaveRequestData.leaveDuration,
                totalDays: leaveRequestData.totalDays,
              },
            }
          : undefined,
        events: {
          create: {
            actorId: requester.id,
            type: "TICKET_CREATED",
            stepKey: requiresApproval ? "approval-1" : isLeaveRequest ? "hr-processing" : "work-processing",
            stepLabel: requiresApproval
              ? effectiveApprovalChain[0]?.label ?? "Onay"
              : isLeaveRequest
                ? "İK işlemi"
                : "İşlem",
            decisionKey: requiresApproval ? "approval_required" : "direct_assignment",
            toStatus: initialStatus,
            isSystem: true,
            visibility: TicketEventVisibility.PUBLIC,
          },
        },
      },
      });

      await initializeTicketWorkflowRuntime(tx, {
        ticketId: createdTicket.id,
        createdAt: createdTicket.createdAt,
        priority: payload.data.priority,
        requestClass: template.requestClass,
        templateSlug: template.slug,
        isLeaveRequest,
        targetAssigneeId,
        approvalSteps: effectiveApprovalChain.map((step) => ({
          role: step.role,
          approverId: step.approverId,
          label: step.label,
        })),
        template: {
          id: template.id,
          slug: template.slug,
          title: template.title,
          requestClass: template.requestClass,
          requiresApproval: templateAllowsApproval,
          defaultWorkflowDefinitionId: template.defaultWorkflowDefinitionId,
          discoveryRequired: template.discoveryRequired,
          intakeSchemaJson: template.intakeSchemaJson,
        },
      });

      await createTicketServiceTargets(tx, {
        ticketId: createdTicket.id,
        startedAt: createdTicket.createdAt,
        targetUnitId: isLeaveRequest ? hrUnit?.id ?? null : effectiveTargetUnitId,
        issueTemplateId: payload.data.issueTemplateId,
        requestClass: template.requestClass,
        priority: payload.data.priority,
      });

      if (attachmentUploads.length > 0) {
        await tx.ticketAttachment.createMany({
          data: await Promise.all(
            attachmentUploads.map(async (upload) => ({
              ticketId: createdTicket.id,
              addedById: actor.id,
              name: upload.name,
              mimeType: upload.type || "application/octet-stream",
              sizeBytes: upload.size,
              fileBytes: Buffer.from(await upload.arrayBuffer()),
            })),
          ),
        });
      }

      await createUserNotifications(tx, [
        {
          userId: payload.data.requesterId,
          ticketId: createdTicket.id,
          title: `${ticketNo} oluşturuldu`,
          description:
            assignmentMode === TicketAssignmentMode.UNIT_QUEUE
              ? actor.id === payload.data.requesterId
                ? "Talebiniz ilgili birimin iş listesine iletildi."
                : `${actor.fullName} adınıza bir talep oluşturdu ve ilgili birimin iş listesine iletti.`
              : actor.id === payload.data.requesterId
                ? "Talebiniz ilgili sorumluya iletildi."
                : `${actor.fullName} adınıza bir talep oluşturdu ve ilgili sorumluya iletti.`,
          href: `/tickets?ticket=${createdTicket.id}`,
        },
        {
          userId: finalAssigneeId,
          ticketId: createdTicket.id,
          title: `${ticketNo} size geldi`,
          description: `${requester.fullName} tarafından açılan kayıt değerlendirmenizi bekliyor.`,
          href: `/incoming-tickets?ticket=${createdTicket.id}`,
        },
        {
          userId:
            assignmentMode === TicketAssignmentMode.UNIT_QUEUE
              ? isLeaveRequest
                ? hrUnit?.managerId ?? null
                : targetUnit?.managerId ?? null
              : null,
          ticketId: createdTicket.id,
          title: `${ticketNo} birim iş listesine geldi`,
          description: `${requester.fullName} tarafından açılan kayıt ekip değerlendirmesini bekliyor.`,
          href: `/incoming-tickets?ticket=${createdTicket.id}`,
        },
      ]);
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        status: "error",
        message: "Kayıt numarası oluşturulurken çakışma oldu. Lütfen yeniden deneyin.",
      };
    }

    throw error;
  }

  revalidateTicketPages();

  if (requester.email || (finalAssignee?.isActive && finalAssignee.email)) {
    const notificationPayload = {
      ticketNo: ticketNoForMessage,
      title,
      priority: payload.data.priority,
      status: initialStatus,
      assignee:
        finalAssignee?.isActive && finalAssignee.email
          ? {
              fullName: finalAssignee.fullName,
              email: finalAssignee.email,
            }
          : null,
      requester: {
        fullName: requester.fullName,
        email: requester.email,
      },
      targetUnitName: isLeaveRequest ? hrUnit?.name : targetUnit?.name,
      requiresApproval,
    } as const;

    after(async () => {
      try {
        await sendTicketCreatedNotification(notificationPayload);
      } catch (error) {
        console.error("Ticket notification email failed", {
          ticketNo: ticketNoForMessage,
          assigneeId: finalAssignee?.id ?? null,
          error,
        });
      }
    });
  }

  const createdForAnotherUser = actor.id !== payload.data.requesterId;
  let successMessage = `${ticketNoForMessage} numaralı talep oluşturuldu.`;
  
  if (requiresApproval) {
    successMessage += ` ${requestClassLabels[template.requestClass]} kaydı onay akışına gönderildi.`;
    if (targetUnit?.name) {
      successMessage += ` Onaydan sonra ${targetUnit.name} departmanına düşecek.`;
    }
  } else {
    successMessage += targetUnit?.name
      ? assignmentMode === TicketAssignmentMode.UNIT_QUEUE
        ? ` ${targetUnit.name} biriminin iş listesine yönlendirildi.`
        : ` Doğrudan ${targetUnit.name} birimine yönlendirildi.`
      : " Doğrudan ilgili ekibe yönlendirildi.";
  }

  if (createdForAnotherUser) {
    successMessage += " Talep seçtiğiniz kullanıcı adına açıldı.";
  }

  return {
    status: "success",
    message: successMessage,
  };
}

export async function approveTicketAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  return approveTicketByUnitManager(formData);
}

export async function rejectTicketAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  return rejectTicketByUnitManager(formData);
}

export async function approveTicketFormAction(formData: FormData): Promise<void> {
  await approveTicketByUnitManager(formData);
}

export async function rejectTicketFormAction(formData: FormData): Promise<void> {
  await rejectTicketByUnitManager(formData);
}

export async function updateTicketStatusByItFormAction(formData: FormData): Promise<void> {
  await updateTicketStatusByIt(formData);
}

export async function claimUnitQueueTicketFormAction(formData: FormData): Promise<void> {
  await claimUnitQueueTicket(formData);
}

export async function claimUnitQueueTicketAction(
  _prevState: TicketActionState,
  formData: FormData,
): Promise<TicketActionState> {
  return claimUnitQueueTicket(formData);
}

export async function releaseUnitQueueTicketFormAction(formData: FormData): Promise<void> {
  await releaseUnitQueueTicket(formData);
}

export async function releaseUnitQueueTicketAction(
  _prevState: TicketActionState,
  formData: FormData,
): Promise<TicketActionState> {
  return releaseUnitQueueTicket(formData);
}

export async function assignUnitQueueTicketFormAction(formData: FormData): Promise<void> {
  await assignUnitQueueTicket(formData);
}

export async function delegateTicketToUnitsFormAction(formData: FormData): Promise<void> {
  await delegateTicketToUnits(formData);
}

export async function delegateTicketToUnitsAction(
  _prevState: TicketActionState,
  formData: FormData,
): Promise<TicketActionState> {
  return delegateTicketToUnits(formData);
}

export async function reopenTicketByRequesterFormAction(formData: FormData): Promise<void> {
  await reopenTicketByRequester(formData);
}

export async function withdrawTicketByRequesterFormAction(formData: FormData): Promise<void> {
  await withdrawTicketByRequester(formData);
}

export async function deleteTicketByRequesterFormAction(formData: FormData): Promise<void> {
  await deleteTicketByRequester(formData);
}

export async function addTicketUpdateAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  return addTicketUpdate(formData);
}

export async function addTicketMaterialAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  return addTicketMaterial(formData);
}

export async function saveTicketVehicleUsageAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  return saveTicketVehicleUsage(formData);
}

export async function deleteTicketMaterialAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  return deleteTicketMaterial(formData);
}

export async function submitAssessmentAnswersAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  return submitAssessmentAnswersActionInternal(formData);
}

export async function addTicketUpdateFormAction(formData: FormData): Promise<void> {
  await addTicketUpdate(formData);
}

export async function submitAssessmentAnswersFormAction(formData: FormData): Promise<void> {
  await submitAssessmentAnswersActionInternal(formData);
}

export async function markLeaveGateExitFormAction(formData: FormData): Promise<void> {
  await markLeaveGateExit(formData);
}

export async function updateTicketUpdateAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  return updateTicketUpdate(formData);
}

export async function deleteTicketUpdateAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  return deleteTicketUpdate(formData);
}

async function approveTicketByUnitManager(formData: FormData): Promise<TicketActionState> {
  const ticketId = formData.get("ticketId") as string;

  if (!ticketId) {
    return {
      status: "error",
      message: "Eksik bilgi.",
    };
  }

  const session = await getAuthSession();
  const approverId = session?.user?.id;

  if (!approverId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const approver = await prisma.user.findUnique({
    where: { id: approverId },
    select: { id: true, role: true, isActive: true, fullName: true },
  });

  if (!approver || !approver.isActive) {
    return {
      status: "error",
      message: "Bu işlem için yetkiniz yok.",
    };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: {
      requester: {
        select: {
          id: true,
          role: true,
          supervisorId: true,
          approvalLines: {
            include: {
              approver: {
                select: {
                  fullName: true,
                },
              },
            },
          },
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
        },
      },
      issueTemplate: {
        select: {
          slug: true,
          requiresApproval: true,
          approvalLevels: true,
          approvalSteps: {
            orderBy: { sortOrder: "asc" },
            select: {
              role: true,
            },
          },
        },
      },
    },
  });

  if (!ticket) {
    return {
      status: "error",
      message: "Talep bulunamadı.",
    };
  }

  if (ticket.status !== TicketStatus.ON_APPROVAL) {
    return {
      status: "error",
      message: "Talep onay aşamasında değil.",
    };
  }

  if (ticket.requesterId === approverId) {
    return {
      status: "error",
      message: "Kendi talebinizi onaylayamazsınız.",
    };
  }

  if (ticket.assigneeId !== approverId) {
    return {
      status: "error",
      message: "Bu talebi onaylama yetkiniz yok.",
    };
  }

  const globalSettings = await getGlobalAppSettings();

  const approvalChain = buildApprovalChain({
    requesterId: ticket.requester.id,
    requesterRole: ticket.requester.role,
    unitManagerId: ticket.requester.unit?.managerId ?? null,
    unitManagerName: ticket.requester.unit?.manager?.fullName ?? null,
    managerApproverId: ticket.requester.unit?.managerApproverId ?? null,
    managerApproverName: ticket.requester.unit?.managerApprover?.fullName ?? null,
    directorApproverId: globalSettings?.directorApproverId ?? null,
    directorApproverName: globalSettings?.directorApprover?.fullName ?? null,
    approvalLines: ticket.requester.approvalLines.map((line) => ({
      role: line.role,
      approverId: line.approverId,
      approverName: line.approver.fullName,
    })),
    skipUnitManager: ticket.requester.role === UserRole.UNIT_MANAGER,
  });
  const effectiveApprovalChain = ticket.issueTemplate?.requiresApproval
    ? resolveEffectiveApprovalChain({
        availableChain: approvalChain,
        configuredRoles: ticket.issueTemplate.approvalSteps.map((step) => step.role),
        approvalLevels: ticket.issueTemplate.approvalLevels,
        templateSlug: ticket.issueTemplate.slug,
      })
    : [];
  const nextApprovalIndex = ticket.approvalLevelCurrent;
  const nextApproverId = effectiveApprovalChain[nextApprovalIndex]?.approverId ?? null;
  const hasMoreApprovalSteps =
    ticket.approvalLevelRequired > 0 &&
    ticket.approvalLevelCurrent < ticket.approvalLevelRequired &&
    Boolean(nextApproverId);

  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        status: hasMoreApprovalSteps ? TicketStatus.ON_APPROVAL : TicketStatus.APPROVED,
        approvedById: hasMoreApprovalSteps ? ticket.approvedById : approverId,
        approvedAt: hasMoreApprovalSteps ? ticket.approvedAt : new Date(),
        assigneeId: hasMoreApprovalSteps ? nextApproverId : ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE ? null : ticket.targetAssigneeId,
        approvalLevelCurrent: hasMoreApprovalSteps ? ticket.approvalLevelCurrent + 1 : ticket.approvalLevelCurrent,
        events: {
          create: {
            actorId: approverId,
            type: "TICKET_APPROVED",
            stepKey: hasMoreApprovalSteps ? `approval-${ticket.approvalLevelCurrent + 1}` : ticket.currentStepKey,
            stepLabel: hasMoreApprovalSteps ? effectiveApprovalChain[nextApprovalIndex]?.label ?? "Onay" : ticket.currentStepLabel,
            decisionKey: hasMoreApprovalSteps ? "next_approval" : "route_to_target",
            fromStatus: ticket.status,
            toStatus: hasMoreApprovalSteps ? TicketStatus.ON_APPROVAL : TicketStatus.APPROVED,
            visibility: TicketEventVisibility.PUBLIC,
          },
        },
      },
    });

    await completeActiveTicketStep(tx, {
      ticketId,
      note: hasMoreApprovalSteps ? "Bir sonraki onay adımına geçti." : "Onay süreci tamamlandı.",
    });
    await activateNextPendingTicketStep(tx, ticketId);

    await createUserNotifications(tx, [
      {
        userId: ticket.requesterId,
        ticketId,
        title: `${ticket.ticketNo} onaylandı`,
        description: hasMoreApprovalSteps
          ? "Talebiniz bir sonraki onay adımına geçti."
          : ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE
            ? "Talebiniz ilgili birimin iş listesine aktarıldı."
            : "Talebiniz işlem aşamasına geçti.",
        href: `/tickets?ticket=${ticketId}`,
      },
      {
        userId: hasMoreApprovalSteps ? nextApproverId : ticket.targetAssigneeId,
        ticketId,
        title: hasMoreApprovalSteps ? `${ticket.ticketNo} onayınızda` : `${ticket.ticketNo} çalışma listenizde`,
        description: hasMoreApprovalSteps
          ? "Bu kayıt için onay sıranız geldi."
          : "Kayıt işlem için hazır durumda.",
        href: `/incoming-tickets?ticket=${ticketId}`,
      },
      {
        userId: !hasMoreApprovalSteps && ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE ? ticket.targetUnitId ? (await tx.unit.findUnique({ where: { id: ticket.targetUnitId }, select: { managerId: true } }))?.managerId ?? null : null : null,
        ticketId,
        title: `${ticket.ticketNo} birim iş listesine geçti`,
        description: `${approver.fullName} kaydı ilgili birimin iş listesine yönlendirdi.`,
        href: `/incoming-tickets?ticket=${ticketId}`,
      },
    ]);
  });

  revalidateTicketPages();

  try {
    await notifyTicketParticipants({
      ticketId,
      actorName: approver.fullName ?? "Sistem",
      summary: hasMoreApprovalSteps
        ? "Talep onaylandı ve bir üst onay adımına gönderildi."
        : "Talep onaylandı ve işleme yönlendirildi.",
    });
  } catch (error) {
    console.error("Ticket approval notification email failed", { ticketId, approverId, error });
  }

  return {
    status: "success",
    message: hasMoreApprovalSteps
      ? "Kayıt onaylandı ve bir üst onay adımına gönderildi."
      : "Kayıt onaylandı ve işleme yönlendirildi.",
  };
}

async function claimUnitQueueTicket(formData: FormData): Promise<TicketActionState> {
  const ticketId = formData.get("ticketId") as string;

  if (!ticketId) {
    return { status: "error", message: "Eksik bilgi." };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return { status: "error", message: "Oturum bulunamadı." };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, fullName: true, role: true, unitId: true, managedUnit: { select: { id: true } } },
  });

  if (!actor) {
    return { status: "error", message: "Kullanıcı bulunamadı." };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      ticketNo: true,
      title: true,
      status: true,
      assigneeId: true,
      assignmentMode: true,
      targetUnitId: true,
      requesterId: true,
      requester: { select: { fullName: true } },
    },
  });

  if (!ticket) {
    return { status: "error", message: "Talep bulunamadı." };
  }

  const cooldownState = await getLatestOwnershipCooldown(ticketId);
  if (cooldownState.active && cooldownState.expiresAt) {
    return {
      status: "error",
      message: `Bu kayıt için yeniden sahiplenme işlemi ${TICKET_OWNERSHIP_COOLDOWN_MINUTES} dakika dolmadan yapılamaz. Tekrar deneyebileceğiniz saat: ${formatTicketActionTime(cooldownState.expiresAt)}.`,
    };
  }

  const canClaim =
    ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE &&
    ticket.status !== TicketStatus.CLOSED &&
    !ticket.assigneeId &&
    (actor.role === UserRole.DIRECTOR ||
      actor.unitId === ticket.targetUnitId ||
      actor.managedUnit?.id === ticket.targetUnitId);

  if (!canClaim) {
    return { status: "error", message: "Bu kayıt şu anda sahiplenilemez." };
  }

  await prisma.$transaction(async (tx) => {
    const targetUnit = ticket.targetUnitId
      ? await tx.unit.findUnique({
          where: { id: ticket.targetUnitId },
          select: { managerId: true },
        })
      : null;

    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        assigneeId: actor.id,
        status: ticket.status === TicketStatus.NEW ? TicketStatus.IN_PROGRESS : ticket.status,
        events: {
          create: {
            actorId: actor.id,
            type: "TICKET_OWNERSHIP_CHANGED",
            decisionKey: "claimed_from_unit_queue",
            fromStatus: ticket.status,
            toStatus: ticket.status === TicketStatus.NEW ? TicketStatus.IN_PROGRESS : ticket.status,
            note: "Kayıt ilgili personel tarafından sahiplenildi.",
            visibility: TicketEventVisibility.INTERNAL,
          },
        },
      },
    });

    await reassignActiveTicketWork(tx, {
      ticketId,
      assigneeId: actor.id,
    });

    await markTicketFirstResponseTarget(tx, ticketId);

    await createOperationalNotifications(tx, {
      ticketId,
      ticketNo: ticket.ticketNo,
      targetUnitId: ticket.targetUnitId,
      requesterId: ticket.requesterId,
      requesterName: ticket.requester.fullName,
      managerId: targetUnit?.managerId ?? null,
      actingUserName: actor.fullName ?? "Sistem",
      assigneeId: actor.id,
      actionLabel: "sahiplendi",
      requesterTitle: `${ticket.ticketNo} işleme alındı`,
      requesterDescription: "Talebiniz ilgili personel tarafından işleme alındı.",
      managerTitle: `${ticket.ticketNo} sahiplenildi`,
      managerDescription: `${ticket.ticketNo} numaralı işi ${actor.fullName} sahiplendi.`,
      assigneeTitle: `${ticket.ticketNo} çalışma listenizde`,
      assigneeDescription: `${ticket.ticketNo} numaralı kayıt artık çalışma listenizde.`,
    });
  });

  revalidateTicketPages();

  return { status: "success", message: "Kayıt sahiplenildi." };
}

async function releaseUnitQueueTicket(formData: FormData): Promise<TicketActionState> {
  const ticketId = formData.get("ticketId") as string;

  if (!ticketId) {
    return { status: "error", message: "Eksik bilgi." };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return { status: "error", message: "Oturum bulunamadı." };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, fullName: true, role: true },
  });

  if (!actor) {
    return { status: "error", message: "Kullanıcı bulunamadı." };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      ticketNo: true,
      status: true,
      assigneeId: true,
      assignmentMode: true,
      targetUnitId: true,
      requesterId: true,
      requester: { select: { fullName: true } },
    },
  });

  if (!ticket) {
    return { status: "error", message: "Talep bulunamadı." };
  }

  const cooldownState = await getLatestOwnershipCooldown(ticketId);
  if (cooldownState.active && cooldownState.expiresAt) {
    return {
      status: "error",
      message: `Bu kayıt için yeniden listeye bırakma işlemi ${TICKET_OWNERSHIP_COOLDOWN_MINUTES} dakika dolmadan yapılamaz. Tekrar deneyebileceğiniz saat: ${formatTicketActionTime(cooldownState.expiresAt)}.`,
    };
  }

  if (ticket.status === TicketStatus.CLOSED) {
    return { status: "error", message: "Kapalı kayıt önce yeniden açılmadan listeye geri bırakılamaz." };
  }

  if (ticket.assignmentMode !== TicketAssignmentMode.UNIT_QUEUE || ticket.assigneeId !== actor.id) {
    return { status: "error", message: "Bu kayıt listeye geri bırakılamaz." };
  }

  await prisma.$transaction(async (tx) => {
    const targetUnit = ticket.targetUnitId
      ? await tx.unit.findUnique({
          where: { id: ticket.targetUnitId },
          select: { managerId: true },
        })
      : null;

    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        assigneeId: null,
        events: {
          create: {
            actorId: actor.id,
            type: "TICKET_OWNERSHIP_CHANGED",
            decisionKey: "returned_to_unit_queue",
            note: "Kayıt tekrar birim iş listesine bırakıldı.",
            visibility: TicketEventVisibility.MANAGER,
          },
        },
      },
    });

    await reassignActiveTicketWork(tx, {
      ticketId,
      assigneeId: null,
    });

    await createUserNotifications(tx, [
      {
        userId: targetUnit?.managerId ?? null,
        ticketId,
        title: `${ticket.ticketNo} listeye geri bırakıldı`,
        description: `${actor.fullName} kaydı tekrar birim iş listesine bıraktı.`,
        href: `/incoming-tickets?ticket=${ticketId}`,
      },
    ]);
  });

  revalidateTicketPages();

  return { status: "success", message: "Kayıt birim iş listesine geri bırakıldı." };
}

async function assignUnitQueueTicket(formData: FormData): Promise<TicketActionState> {
  const ticketId = formData.get("ticketId") as string;
  const assigneeId = (formData.get("assigneeId") as string | null)?.trim() ?? "";

  if (!ticketId || !assigneeId) {
    return { status: "error", message: "Eksik bilgi." };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return { status: "error", message: "Oturum bulunamadı." };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, fullName: true, role: true },
  });

  if (!actor) {
    return { status: "error", message: "Kullanıcı bulunamadı." };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      ticketNo: true,
      status: true,
      assigneeId: true,
      assignmentMode: true,
      targetUnitId: true,
      requesterId: true,
      requester: { select: { fullName: true } },
      targetUnit: {
        select: {
          managerId: true,
          members: {
            where: { isActive: true },
            select: { id: true, fullName: true },
          },
        },
      },
    },
  });

  if (!ticket) {
    return { status: "error", message: "Talep bulunamadı." };
  }

  const canAssign =
    ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE &&
    ticket.status !== TicketStatus.CLOSED &&
    (ticket.targetUnit?.managerId === actorId || actor.role === UserRole.DIRECTOR);

  if (!canAssign) {
    return { status: "error", message: "Bu kayıt için dağıtım yetkiniz yok." };
  }

  const selectedMember = ticket.targetUnit?.members.find((member) => member.id === assigneeId);

  if (!selectedMember) {
    return { status: "error", message: "Seçilen personel ilgili birimde bulunmuyor." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        assigneeId,
        status: ticket.status === TicketStatus.NEW ? TicketStatus.IN_PROGRESS : ticket.status,
        events: {
          create: {
            actorId,
            type: "TICKET_OWNERSHIP_CHANGED",
            decisionKey: "assigned_by_manager",
            fromStatus: ticket.status,
            toStatus: ticket.status === TicketStatus.NEW ? TicketStatus.IN_PROGRESS : ticket.status,
            note: `${selectedMember.fullName} kaydın sorumlusu olarak belirlendi.`,
            visibility: TicketEventVisibility.INTERNAL,
          },
        },
      },
    });

    await reassignActiveTicketWork(tx, {
      ticketId,
      assigneeId,
    });

    await markTicketFirstResponseTarget(tx, ticketId);

    await createOperationalNotifications(tx, {
      ticketId,
      ticketNo: ticket.ticketNo,
      targetUnitId: ticket.targetUnitId,
      requesterId: ticket.requesterId,
      requesterName: ticket.requester.fullName,
      managerId: actorId,
      actingUserName: actor.fullName ?? "Sistem",
      assigneeId,
      actionLabel: "yönlendirildi",
      requesterTitle: `${ticket.ticketNo} işleme alındı`,
      requesterDescription: "Talebiniz ilgili personelin çalışma listesine alındı.",
      managerTitle: `${ticket.ticketNo} personele yönlendirildi`,
      managerDescription: `${ticket.ticketNo} numaralı iş ${selectedMember.fullName} personeline yönlendirildi.`,
      assigneeTitle: `${ticket.ticketNo} çalışma listenizde`,
      assigneeDescription: `${ticket.ticketNo} numaralı kayıt size yönlendirildi.`,
    });
  });

  revalidateTicketPages();

  return { status: "success", message: "Kayıt ilgili personele yönlendirildi." };
}

async function rejectTicketByUnitManager(formData: FormData): Promise<TicketActionState> {
  const ticketId = formData.get("ticketId") as string;
  const rejectReason = (formData.get("rejectReason") as string | null)?.trim() ?? "";

  if (!ticketId) {
    return {
      status: "error",
      message: "Eksik bilgi.",
    };
  }

  const session = await getAuthSession();
  const approverId = session?.user?.id;

  if (!approverId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const approver = await prisma.user.findUnique({
    where: { id: approverId },
    select: { id: true, role: true, isActive: true, fullName: true },
  });

  if (!approver || !approver.isActive) {
    return {
      status: "error",
      message: "Bu işlem için yetkiniz yok.",
    };
  }

  if (!rejectReason) {
    return {
      status: "error",
      message: "Red nedeni zorunludur.",
    };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: { requester: { select: { id: true } } },
  });

  if (!ticket) {
    return {
      status: "error",
      message: "Talep bulunamadı.",
    };
  }

  if (ticket.status !== TicketStatus.ON_APPROVAL) {
    return {
      status: "error",
      message: "Talep onay aşamasında değil.",
    };
  }

  if (ticket.requesterId === approverId) {
    return {
      status: "error",
      message: "Kendi talebinizi reddedemezsiniz.",
    };
  }

  if (ticket.assigneeId !== approverId) {
    return {
      status: "error",
      message: "Bu talebi reddetme yetkiniz yok.",
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        status: TicketStatus.REJECTED,
        description: `Red Nedeni: ${rejectReason}\n\n${ticket.description || ""}`,
        events: {
          create: {
            actorId: approverId,
            type: "TICKET_REJECTED",
            stepKey: ticket.currentStepKey,
            stepLabel: ticket.currentStepLabel,
            decisionKey: "approval_rejected",
            fromStatus: ticket.status,
            toStatus: TicketStatus.REJECTED,
            note: rejectReason,
            visibility: TicketEventVisibility.PUBLIC,
          },
        },
      },
    });

    await cancelRemainingTicketSteps(tx, {
      ticketId,
      note: rejectReason,
    });

    await cancelTicketServiceTargets(tx, ticketId);
  });

  revalidateTicketPages();

  try {
    await notifyTicketParticipants({
      ticketId,
      actorName: approver.fullName ?? "Sistem",
      summary: `Talep reddedildi. Red nedeni: ${rejectReason}`,
    });
  } catch (error) {
    console.error("Ticket reject notification email failed", { ticketId, approverId, error });
  }

  return {
    status: "success",
    message: "Talep reddedildi.",
  };
}

async function updateTicketStatusByIt(formData: FormData): Promise<TicketActionState> {
  const ticketId = formData.get("ticketId") as string;
  const nextStatus = formData.get("nextStatus") as TicketStatus;
  const operationType = (formData.get("operationType") as string | null)?.trim() ?? "";
  const actionNote = (formData.get("actionNote") as string | null)?.trim() ?? "";

  if (!ticketId || !nextStatus) {
    return {
      status: "error",
      message: "Eksik bilgi.",
    };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true, fullName: true },
  });

  if (!actor || !actor.isActive) {
    return {
      status: "error",
      message: "Bu işlem için yetkiniz yok.",
    };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: {
      childTickets: {
        select: {
          id: true,
          status: true,
        },
      },
      requester: {
        select: {
          fullName: true,
        },
      },
      targetUnit: {
        select: {
          managerId: true,
        },
      },
    },
  });

  if (!ticket) {
    return {
      status: "error",
      message: "Talep bulunamadı.",
    };
  }

  const canOperate = actor.role === UserRole.DIRECTOR || ticket.assigneeId === actorId;
  const waitingForDelegatedUnits =
    ticket.businessStatus === TicketBusinessStatus.WAITING_EXTERNAL &&
    ticket.childTickets.some((child) => child.status !== TicketStatus.RESOLVED && child.status !== TicketStatus.CLOSED);

  if (!canOperate) {
    return {
      status: "error",
      message: "Sadece size atanmış talebi yönetebilirsiniz.",
    };
  }

  if (waitingForDelegatedUnits) {
    return {
      status: "error",
      message: "Ana talep, alt talepler tamamlanana kadar diğer birimlerden gelecek sonucu bekliyor.",
    };
  }

  const allowedTransitions: Partial<Record<TicketStatus, TicketStatus[]>> = {
    [TicketStatus.NEW]: [TicketStatus.IN_PROGRESS, TicketStatus.WAITING, TicketStatus.CLOSED],
    [TicketStatus.APPROVED]: [TicketStatus.IN_PROGRESS, TicketStatus.WAITING, TicketStatus.CLOSED],
    [TicketStatus.IN_PROGRESS]: [TicketStatus.WAITING, TicketStatus.RESOLVED, TicketStatus.CLOSED],
    [TicketStatus.WAITING]: [TicketStatus.IN_PROGRESS, TicketStatus.RESOLVED, TicketStatus.CLOSED],
    [TicketStatus.RESOLVED]: [TicketStatus.CLOSED],
    [TicketStatus.CLOSED]: [TicketStatus.IN_PROGRESS],
  };

  const allowedNext = allowedTransitions[ticket.status] ?? [];
  if (!allowedNext.includes(nextStatus)) {
    return {
      status: "error",
      message: "Geçersiz durum geçişi.",
    };
  }

  if (nextStatus === TicketStatus.RESOLVED && !operationType && !actionNote) {
    return {
      status: "error",
      message: "Çözümü tamamlandı olarak işaretlemek için işlem tipi ve açıklama girin.",
    };
  }

  const operationLabel = await resolveOperationTypeLabel(operationType);
  const operationNote = formatTicketOperationNote(operationLabel, actionNote);

  if (
    (nextStatus === TicketStatus.RESOLVED || nextStatus === TicketStatus.CLOSED) &&
    ticket.childTickets.some((child) => child.status !== TicketStatus.RESOLVED && child.status !== TicketStatus.CLOSED)
  ) {
    return {
      status: "error",
      message: "Alt talepler tamamlanmadan ana talep kapatılamaz.",
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        status: nextStatus,
        resolvedAt:
          nextStatus === TicketStatus.RESOLVED
            ? new Date()
            : ticket.status === TicketStatus.CLOSED && nextStatus === TicketStatus.IN_PROGRESS
              ? null
              : ticket.resolvedAt,
        events: {
          create: {
            actorId,
            type: "TICKET_STATUS_CHANGED",
            stepKey: ticket.currentStepKey,
            stepLabel: ticket.currentStepLabel,
            decisionKey:
              nextStatus === TicketStatus.RESOLVED || nextStatus === TicketStatus.CLOSED
                ? "work_completed"
                : ticket.status === TicketStatus.CLOSED && nextStatus === TicketStatus.IN_PROGRESS
                  ? "work_reopened"
                  : "status_progressed",
            fromStatus: ticket.status,
            toStatus: nextStatus,
            note: operationNote,
            visibility: TicketEventVisibility.PUBLIC,
          },
        },
        comments:
          operationNote
            ? {
                create: {
                  authorId: actorId,
                  body: operationNote,
                  isInternal: true,
                },
              }
            : undefined,
      },
    });

    if (nextStatus === TicketStatus.IN_PROGRESS) {
      await resumeTicketServiceTargets(tx, ticketId);
      await markTicketFirstResponseTarget(tx, ticketId);
    }

    if (nextStatus === TicketStatus.WAITING) {
      await pauseTicketServiceTargets(tx, ticketId);
    }

    if (nextStatus === TicketStatus.RESOLVED || nextStatus === TicketStatus.CLOSED) {
      await resumeTicketServiceTargets(tx, ticketId);
      await markTicketFirstResponseTarget(tx, ticketId);
      await markTicketResolutionTarget(tx, ticketId);
    }

    if (nextStatus === TicketStatus.RESOLVED || nextStatus === TicketStatus.CLOSED) {
      const completedStep = await completeActiveTicketStep(tx, {
        ticketId,
        note: operationNote || `Durum ${getStatusLabel(nextStatus)} olarak güncellendi.`,
      });
      if (completedStep?.id) {
        await releaseDependentTasksForProcessStep(tx, {
          processStepId: completedStep.id,
        });

        if (
          ticket.requestModel === "DYNAMIC" &&
          ticket.activeProcessInstanceId &&
          completedStep.processNodeInstanceId
        ) {
          await activateWorkflowTransitions(tx, {
            ticketId,
            processInstanceId: ticket.activeProcessInstanceId,
            completedNodeInstanceId: completedStep.processNodeInstanceId,
          });
        }
      }

      if (ticket.requestModel !== "DYNAMIC") {
        await activateNextPendingTicketStep(tx, ticketId);
      }
    }

    if (ticket.status === TicketStatus.CLOSED && nextStatus === TicketStatus.IN_PROGRESS) {
      await reopenTicketWorkStep(tx, {
        ticketId,
        assigneeId: actorId,
        dueAt: null,
        label: "Yeniden işlem",
      });
    }

    await createOperationalNotifications(tx, {
      ticketId,
      ticketNo: ticket.ticketNo,
      targetUnitId: ticket.targetUnitId,
      requesterId: ticket.requesterId,
      requesterName: ticket.requester.fullName,
      managerId: ticket.targetUnit?.managerId ?? null,
      actingUserName: actor.fullName ?? "Sistem",
      assigneeId: ticket.assigneeId,
      actionLabel: nextStatus === TicketStatus.RESOLVED ? "tamamladı" : "güncelledi",
      requesterDescription:
        nextStatus === TicketStatus.RESOLVED || nextStatus === TicketStatus.CLOSED
          ? "Talebiniz tamamlandı."
          : `Talebiniz ${getStatusLabel(nextStatus).toLocaleLowerCase("tr-TR")} durumuna alındı.`,
      requesterTitle:
        nextStatus === TicketStatus.RESOLVED || nextStatus === TicketStatus.CLOSED
          ? `${ticket.ticketNo} tamamlandı`
          : `${ticket.ticketNo} güncellendi`,
      managerTitle:
        nextStatus === TicketStatus.RESOLVED || nextStatus === TicketStatus.CLOSED
          ? `${ticket.ticketNo} tamamlandı`
          : `${ticket.ticketNo} güncellendi`,
      managerDescription:
        nextStatus === TicketStatus.RESOLVED || nextStatus === TicketStatus.CLOSED
          ? `${ticket.ticketNo} numaralı işi ${actor.fullName} tamamladı.`
          : `${ticket.ticketNo} numaralı işi ${actor.fullName} güncelledi.`,
      assigneeTitle:
        nextStatus === TicketStatus.RESOLVED || nextStatus === TicketStatus.CLOSED
          ? `${ticket.ticketNo} tamamlandı`
          : `${ticket.ticketNo} güncellendi`,
      assigneeDescription: `${ticket.ticketNo} numaralı kayıt üzerinde durum değişikliği yapıldı.`,
    });

    if (ticket.parentTicketId) {
      await syncParentTicketProgress(tx, ticket.parentTicketId);
    }
  });

  revalidateTicketPages();

  try {
    await notifyTicketParticipants({
      ticketId,
      actorName: actor.fullName ?? "Sistem",
      summary: operationNote || `Talep durumu ${getStatusLabel(nextStatus)} olarak güncellendi.`,
    });
  } catch (error) {
    console.error("Ticket status notification email failed", { ticketId, actorId, error });
  }

  return {
    status: "success",
    message: "Talep durumu güncellendi.",
  };
}

async function getLatestOwnershipCooldown(ticketId: string) {
  const latestOwnershipEvent = await prisma.ticketEvent.findFirst({
    where: {
      ticketId,
      type: "TICKET_OWNERSHIP_CHANGED",
      decisionKey: {
        in: ["claimed_from_unit_queue", "returned_to_unit_queue"],
      },
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  return getOwnershipCooldownState(latestOwnershipEvent?.createdAt ?? null);
}

function formatTicketActionTime(value: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  }).format(value);
}

async function syncParentTicketProgress(tx: Prisma.TransactionClient, parentTicketId: string) {
  const childTickets = await tx.ticket.findMany({
    where: {
      parentTicketId,
    },
    select: {
      id: true,
      status: true,
    },
  });

  if (childTickets.length === 0) {
    return;
  }

  const allCompleted = childTickets.every(
    (child) => child.status === TicketStatus.RESOLVED || child.status === TicketStatus.CLOSED,
  );

  await tx.ticket.update({
    where: { id: parentTicketId },
    data: {
      status: allCompleted ? TicketStatus.IN_PROGRESS : TicketStatus.WAITING,
      businessStatus: allCompleted ? TicketBusinessStatus.IN_EXECUTION : TicketBusinessStatus.WAITING_EXTERNAL,
      events: {
        create: {
          type: "TICKET_STATUS_CHANGED",
          eventKey: allCompleted ? "delegation.completed" : "delegation.pending",
          decisionKey: allCompleted ? "delegated_units_completed" : "delegated_units_waiting",
          note: allCompleted
            ? "Alt talepler tamamlandı, ana talep yeniden ilgili birimin aktif iş listesine alındı."
            : "Ana talep, diğer birimlerde yürütülen alt taleplerin sonucunu bekliyor.",
          visibility: TicketEventVisibility.INTERNAL,
          isSystem: true,
        },
      },
    },
  });
}

async function delegateTicketToUnits(formData: FormData): Promise<TicketActionState> {
  const ticketId = (formData.get("ticketId") as string | null)?.trim() ?? "";
  const submittedUnitIds = formData
    .getAll("delegateUnitIds")
    .map((value) => String(value).trim())
    .filter(Boolean);
  const submittedNotes = formData
    .getAll("delegationNotes")
    .map((value) => String(value).trim());

  if (!ticketId || submittedUnitIds.length === 0) {
    return {
      status: "error",
      message: "Talep ve en az bir birim seçmelisiniz.",
    };
  }

  if (submittedUnitIds.length !== submittedNotes.length) {
    return {
      status: "error",
      message: "Alt talep satırları eksik kaydedilmiş görünüyor. Lütfen tekrar deneyin.",
    };
  }

  const delegationEntries = submittedUnitIds.map((unitId, index) => ({
    unitId,
    note: submittedNotes[index] ?? "",
  }));

  if (delegationEntries.some((entry) => !entry.note)) {
    return {
      status: "error",
      message: "Her alt talep için açıklama girmelisiniz.",
    };
  }

  if (new Set(delegationEntries.map((entry) => entry.unitId)).size !== delegationEntries.length) {
    return {
      status: "error",
      message: "Aynı birim için birden fazla alt talep gönderilemez.",
    };
  }

  const unitNotes = new Map(delegationEntries.map((entry) => [entry.unitId, entry.note] as const));

  const session = await getAuthSession();
  const actorId = session?.user?.id;
  if (!actorId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, fullName: true, role: true, isActive: true },
  });

  if (!actor || !actor.isActive) {
    return {
      status: "error",
      message: "Bu işlem için yetkiniz yok.",
    };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: {
      requester: {
        select: {
          fullName: true,
        },
      },
      childTickets: {
        select: {
          targetUnitId: true,
          status: true,
        },
      },
      issueTemplate: {
        select: {
          requestClass: true,
        },
      },
    },
  });

  if (!ticket) {
    return {
      status: "error",
      message: "Talep bulunamadı.",
    };
  }

  const canOperate = actor.role === UserRole.DIRECTOR || ticket.assigneeId === actor.id;
  if (!canOperate) {
    return {
      status: "error",
      message: "Sadece size atanmış talebi birimlere dağıtabilirsiniz.",
    };
  }

  if (ticket.parentTicketId) {
    return {
      status: "error",
      message: "Alt talepler tekrar bölünemez.",
    };
  }

  if (ticket.businessStatus === TicketBusinessStatus.WAITING_EXTERNAL) {
    return {
      status: "error",
      message: "Bu ana talep zaten diğer birimlerden sonuç bekliyor.",
    };
  }

  const existingUnitIds = new Set(
    ticket.childTickets
      .filter((child) => child.status !== TicketStatus.REJECTED && child.status !== TicketStatus.CLOSED)
      .map((child) => child.targetUnitId)
      .filter((value): value is string => Boolean(value)),
  );

  const uniqueUnitIds = [...new Set(submittedUnitIds)].filter((unitId) => !existingUnitIds.has(unitId));
  if (uniqueUnitIds.length === 0) {
    return {
      status: "error",
      message: "Seçilen birimler için zaten açık alt talep bulunuyor.",
    };
  }

  const units = await prisma.unit.findMany({
    where: {
      id: {
        in: uniqueUnitIds,
      },
    },
    select: {
      id: true,
      name: true,
      managerId: true,
    },
  });

  if (units.length !== uniqueUnitIds.length) {
    return {
      status: "error",
      message: "Seçilen birimlerden biri bulunamadı.",
    };
  }

  await prisma.$transaction(async (tx) => {
    for (const unit of units) {
      const childTicketNo = await allocateTicketNoFromTx(tx);
      const unitNote = unitNotes.get(unit.id) ?? "";
      const childTicket = await tx.ticket.create({
        data: {
          ticketNo: childTicketNo,
          title: `${ticket.title} - ${unit.name}`,
          parentTicketId: ticket.id,
          requesterId: ticket.requesterId,
          originalRequesterId: ticket.originalRequesterId ?? ticket.requesterId,
          assigneeId: null,
          targetUnitId: unit.id,
          issueGroupId: ticket.issueGroupId,
          issueTemplateId: ticket.issueTemplateId,
          customIssueText: ticket.customIssueText,
          description: [ticket.description?.trim(), unitNote ? `Birim notu: ${unitNote}` : null]
            .filter(Boolean)
            .join("\n\n"),
          priority: ticket.priority,
          status: TicketStatus.NEW,
          assignmentMode: TicketAssignmentMode.UNIT_QUEUE,
          source: "unit_delegation",
          requestModel: TicketRequestModel.DYNAMIC,
          businessStatus: TicketBusinessStatus.OPEN,
          intakeDataJson: ticket.intakeDataJson ?? Prisma.JsonNull,
          events: {
            create: {
              actorId: actor.id,
              type: "TICKET_CREATED",
              stepKey: "unit-delegation",
              stepLabel: `${unit.name} alt talebi`,
              decisionKey: "delegated_to_unit",
              toStatus: TicketStatus.NEW,
              note: unitNote
                ? `${unit.name} birimi için alt talep oluşturuldu. Not: ${unitNote}`
                : `${unit.name} birimi için alt talep oluşturuldu.`,
              visibility: TicketEventVisibility.INTERNAL,
              isSystem: true,
            },
          },
        },
      });

      await createTicketServiceTargets(tx, {
        ticketId: childTicket.id,
        startedAt: childTicket.createdAt,
        targetUnitId: unit.id,
        issueTemplateId: ticket.issueTemplateId,
        requestClass: ticket.issueTemplate?.requestClass ?? RequestClass.TASK,
        priority: ticket.priority,
      });
    }

    await tx.ticket.update({
      where: { id: ticket.id },
      data: {
        status: TicketStatus.WAITING,
        businessStatus: TicketBusinessStatus.WAITING_EXTERNAL,
        events: {
          create: {
            actorId: actor.id,
            type: "TICKET_STATUS_CHANGED",
            eventKey: "delegation.created",
            decisionKey: "delegated_to_units",
            fromStatus: ticket.status,
            toStatus: TicketStatus.WAITING,
            note: `${units.map((unit) => unit.name).join(", ")} birimlerine alt talep gönderildi. Ana talep diğer birimlerden sonuç bekliyor.`,
            visibility: TicketEventVisibility.INTERNAL,
          },
        },
      },
    });

    await createOperationalNotifications(tx, {
      ticketId: ticket.id,
      ticketNo: ticket.ticketNo,
      targetUnitId: ticket.targetUnitId,
      requesterId: ticket.requesterId,
      requesterName: ticket.requester.fullName,
      managerId: null,
      actingUserName: actor.fullName ?? "Sistem",
      assigneeId: ticket.assigneeId,
      actionLabel: "birimlere dağıttı",
      requesterTitle: `${ticket.ticketNo} alt taleplere ayrildi`,
      requesterDescription: "Talebiniz ilgili birimlere alt talepler olarak gönderildi.",
      assigneeTitle: `${ticket.ticketNo} alt taleplere ayrıldı`,
      assigneeDescription: `${ticket.ticketNo} numaralı ana talep diğer birimlerden sonuç bekliyor.`,
    });
  });

  revalidateTicketPages();

  return {
    status: "success",
    message: "Talep ilgili birimlere alt talepler olarak dağıtıldı.",
  };
}

async function reopenTicketByRequester(formData: FormData): Promise<TicketActionState> {
  const ticketId = formData.get("ticketId") as string;
  const actionNote = (formData.get("actionNote") as string | null)?.trim() ?? "";

  if (!ticketId) {
    return {
      status: "error",
      message: "Eksik bilgi.",
    };
  }

  const session = await getAuthSession();
  const requesterId = session?.user?.id;

  if (!requesterId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: {
      issueTemplate: {
        select: {
          defaultAssigneeId: true,
        },
      },
      events: {
        where: {
          toStatus: TicketStatus.CLOSED,
        },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          createdAt: true,
        },
      },
    },
  });

  if (!ticket) {
    return {
      status: "error",
      message: "Talep bulunamadı.",
    };
  }

  if (ticket.requesterId !== requesterId) {
    return {
      status: "error",
      message: "Sadece kendi talebinizi geri açabilirsiniz.",
    };
  }

  if (ticket.status !== TicketStatus.CLOSED) {
    return {
      status: "error",
      message: "Sadece kapanmış talep geri açılabilir.",
    };
  }

  const latestClosedAt = ticket.events[0]?.createdAt ?? ticket.updatedAt;
  const reopenDeadline = getReopenDeadline(latestClosedAt);
  if (new Date() > reopenDeadline) {
    const deadlineLabel = new Intl.DateTimeFormat("tr-TR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Istanbul",
    }).format(reopenDeadline);

    return {
      status: "error",
      message: `Talep kapanıştan sonraki ${TICKET_REOPEN_WINDOW_DAYS} gün içinde yeniden açılabilir. Son süre: ${deadlineLabel}.`,
    };
  }

  const operationLabel = (await resolveOperationTypeLabel("reopened_followup")) ?? "Ek takip için yeniden açıldı";
  const operationNote = formatTicketOperationNote(operationLabel, actionNote);
  const globalSettings = await prisma.appSettings.findUnique({
    where: { key: "global" },
    select: { fallbackAssigneeId: true },
  });

  const fallbackWorker = await prisma.user.findFirst({
    where: {
      isActive: true,
      OR: [
        ...(globalSettings?.fallbackAssigneeId ? [{ id: globalSettings.fallbackAssigneeId }] : []),
        {
          role: {
            in: [UserRole.DIRECTOR, UserRole.UNIT_MANAGER, UserRole.MANAGER],
          },
        },
      ],
    },
    orderBy: { createdAt: "asc" },
  });

  const reopenedAssigneeId =
    ticket.targetAssigneeId ||
    ticket.assigneeId ||
    ticket.issueTemplate?.defaultAssigneeId ||
    fallbackWorker?.id ||
    null;

  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        status: TicketStatus.IN_PROGRESS,
        assigneeId: reopenedAssigneeId,
        resolvedAt: null,
        events: {
          create: {
            actorId: requesterId,
            type: "TICKET_REOPENED",
            decisionKey: "requester_reopened",
            fromStatus: ticket.status,
            toStatus: TicketStatus.IN_PROGRESS,
            note: operationNote,
            visibility: TicketEventVisibility.PUBLIC,
          },
        },
        comments:
          operationNote
            ? {
                create: {
                  authorId: requesterId,
                  body: operationNote,
                  isInternal: false,
                },
              }
            : undefined,
      },
    });

    await reopenTicketWorkStep(tx, {
      ticketId,
      assigneeId: reopenedAssigneeId,
      dueAt: null,
      label: "Yeniden işlem",
    });
  });

  revalidateTicketPages();

  try {
    const requester = await prisma.user.findUnique({
      where: { id: requesterId },
      select: { fullName: true },
    });
    await notifyTicketParticipants({
      ticketId,
      actorName: requester?.fullName ?? "Sistem",
      summary: operationNote || "Talep yeniden açıldı.",
    });
  } catch (error) {
    console.error("Ticket reopen notification email failed", { ticketId, requesterId, error });
  }

  return {
    status: "success",
    message: "Talep yeniden açıldı ve tekrar işleme alındı.",
  };
}

async function withdrawTicketByRequester(formData: FormData): Promise<TicketActionState> {
  const ticketId = (formData.get("ticketId") as string | null)?.trim() ?? "";

  if (!ticketId) {
    return {
      status: "error",
      message: "Talep seçilmedi.",
    };
  }

  const session = await getAuthSession();
  const requesterId = session?.user?.id;

  if (!requesterId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      ticketNo: true,
      requesterId: true,
      status: true,
      targetUnitId: true,
      assigneeId: true,
      childTickets: {
        select: {
          id: true,
          status: true,
        },
      },
    },
  });

  if (!ticket) {
    return {
      status: "error",
      message: "Talep bulunamadı.",
    };
  }

  if (ticket.requesterId !== requesterId) {
    return {
      status: "error",
      message: "Sadece kendi talebinizi geri çekebilirsiniz.",
    };
  }

  if (!(ticket.status === TicketStatus.NEW || ticket.status === TicketStatus.ON_APPROVAL)) {
    return {
      status: "error",
      message: "Sadece yeni veya onay bekleyen talepler geri çekilebilir.",
    };
  }

  if (ticket.childTickets.some((child) => child.status !== TicketStatus.REJECTED && child.status !== TicketStatus.CLOSED)) {
    return {
      status: "error",
      message: "Alt taleplere ayrılmış kayıt geri çekilemez.",
    };
  }

  const requester = await prisma.user.findUnique({
    where: { id: requesterId },
    select: { fullName: true },
  });

  const operationNote = "Talep sahibi tarafından geri çekildi.";

  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        status: TicketStatus.REJECTED,
        resolvedAt: null,
        events: {
          create: {
            actorId: requesterId,
            type: "TICKET_REJECTED",
            decisionKey: "requester_withdrew",
            fromStatus: ticket.status,
            toStatus: TicketStatus.REJECTED,
            note: operationNote,
            visibility: TicketEventVisibility.PUBLIC,
          },
        },
        comments: {
          create: {
            authorId: requesterId,
            body: operationNote,
            isInternal: false,
          },
        },
      },
    });

    await cancelRemainingTicketSteps(tx, {
      ticketId,
      note: operationNote,
    });
    await cancelTicketServiceTargets(tx, ticketId);
  });

  revalidateTicketPages();

  try {
    await notifyTicketParticipants({
      ticketId,
      actorName: requester?.fullName ?? "Sistem",
      summary: operationNote,
    });
  } catch (error) {
    console.error("Ticket withdraw notification email failed", { ticketId, requesterId, error });
  }

  return {
    status: "success",
    message: `${ticket.ticketNo} geri çekildi.`,
  };
}

async function deleteTicketByRequester(formData: FormData): Promise<TicketActionState> {
  const ticketId = (formData.get("ticketId") as string | null)?.trim() ?? "";

  if (!ticketId) {
    return {
      status: "error",
      message: "Talep seçilmedi.",
    };
  }

  const session = await getAuthSession();
  const requesterId = session?.user?.id;

  if (!requesterId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      ticketNo: true,
      requesterId: true,
      status: true,
      createdAt: true,
      childTickets: {
        select: {
          id: true,
          status: true,
        },
      },
    },
  });

  if (!ticket) {
    return {
      status: "error",
      message: "Talep bulunamadı.",
    };
  }

  if (ticket.requesterId !== requesterId) {
    return {
      status: "error",
      message: "Sadece kendi talebinizi silebilirsiniz.",
    };
  }

  if (
    ticket.status !== TicketStatus.NEW &&
    ticket.status !== TicketStatus.ON_APPROVAL &&
    ticket.status !== TicketStatus.REJECTED
  ) {
    return {
      status: "error",
      message: "Sadece erken aşamadaki veya geri çekilmiş talepler silinebilir.",
    };
  }

  if (ticket.childTickets.some((child) => child.status !== TicketStatus.REJECTED && child.status !== TicketStatus.CLOSED)) {
    return {
      status: "error",
      message: "Alt taleplere ayrılmış kayıt silinemez.",
    };
  }

  const deleteDeadline = getRequesterDeleteDeadline(ticket.createdAt);
  if (new Date() > deleteDeadline) {
    const deadlineLabel = new Intl.DateTimeFormat("tr-TR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Istanbul",
    }).format(deleteDeadline);

    return {
      status: "error",
      message: `Kayıt yalnızca ilk ${REQUESTER_DELETE_WINDOW_HOURS} saat içinde silinebilir. Son süre: ${deadlineLabel}.`,
    };
  }

  await prisma.ticket.delete({
    where: { id: ticketId },
  });

  revalidateTicketPages();

  return {
    status: "success",
    message: `${ticket.ticketNo} kalıcı olarak silindi.`,
  };
}

async function submitAssessmentAnswersActionInternal(formData: FormData): Promise<TicketActionState> {
  const assessmentId = (formData.get("assessmentId") as string | null)?.trim() ?? "";

  if (!assessmentId) {
    return {
      status: "error",
      message: "Assessment seçilmedi.",
    };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, isActive: true, role: true, unitId: true },
  });

  if (!actor || !actor.isActive) {
    return {
      status: "error",
      message: "Bu işlem için yetkiniz yok.",
    };
  }

  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    select: {
      id: true,
      ownerUserId: true,
      ownerUnitId: true,
      ticket: {
        select: {
          assigneeId: true,
        },
      },
    },
  });

  if (!assessment) {
    return {
      status: "error",
      message: "Assessment bulunamadı.",
    };
  }

  const canSubmit =
    actor.role === UserRole.DIRECTOR ||
    assessment.ownerUserId === actor.id ||
    (assessment.ownerUnitId && assessment.ownerUnitId === actor.unitId) ||
    assessment.ticket.assigneeId === actor.id;

  if (!canSubmit) {
    return {
      status: "error",
      message: "Bu assessment için cevap girme yetkiniz yok.",
    };
  }

  const answers = extractAssessmentAnswers(formData);
  if (answers.length === 0) {
    return {
      status: "error",
      message: "En az bir assessment cevabı girin.",
    };
  }

  await prisma.$transaction(async (tx) => {
    await submitAssessmentAnswers(tx, {
      assessmentId,
      actorId: actor.id,
      answers,
    });
  });

  revalidateTicketPages();

  return {
    status: "success",
    message: "Assessment cevapları kaydedildi.",
  };
}

async function addTicketUpdate(formData: FormData): Promise<TicketActionState> {
  const ticketId = formData.get("ticketId") as string;
  const note = (formData.get("note") as string | null)?.trim() ?? "";
  const operationType = (formData.get("operationType") as string | null)?.trim() ?? "";
  const requestedVisibility = (formData.get("visibility") as string | null)?.trim() ?? "internal";
  const operationLabel = await resolveOperationTypeLabel(operationType);
  const operationNote = formatTicketOperationNote(operationLabel, note);

  if (!ticketId || !operationNote) {
    return {
      status: "error",
      message: "Talep ve güncelleme notu zorunlu.",
    };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true, fullName: true },
  });

  if (!actor || !actor.isActive) {
    return {
      status: "error",
      message: "Bu işlem için yetkiniz yok.",
    };
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      ticketNo: true,
      requesterId: true,
      assigneeId: true,
      status: true,
      requester: {
        select: {
          fullName: true,
        },
      },
      targetUnit: {
        select: {
          managerId: true,
        },
      },
    },
  });

  if (!ticket) {
    return {
      status: "error",
      message: "Talep bulunamadı.",
    };
  }

  const canOperate = actor.role === UserRole.DIRECTOR || actor.id === ticket.assigneeId || actor.id === ticket.requesterId;

  if (!canOperate) {
    return {
      status: "error",
      message: "Bu talep için güncelleme ekleme yetkiniz yok.",
    };
  }

  const isInternal =
    actor.id === ticket.requesterId
      ? false
      : requestedVisibility === "internal";

  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        comments: {
          create: {
            authorId: actorId,
            body: operationNote,
            isInternal,
          },
        },
        events: {
          create: {
            actorId,
            type: "TICKET_NOTE_ADDED",
            fromStatus: ticket.status,
            toStatus: ticket.status,
            note: operationNote,
            visibility: isInternal ? TicketEventVisibility.INTERNAL : TicketEventVisibility.PUBLIC,
          },
        },
      },
    });

    await createOperationalNotifications(tx, {
      ticketId,
      ticketNo: ticket.ticketNo,
      targetUnitId: null,
      requesterId: ticket.requesterId,
      requesterName: ticket.requester.fullName,
      managerId: ticket.targetUnit?.managerId ?? null,
      actingUserName: actor.fullName ?? "Sistem",
      assigneeId: ticket.assigneeId,
      actionLabel: "güncelledi",
      requesterDescription: isInternal ? "Talebiniz üzerinde işlem devam ediyor." : operationNote,
      requesterTitle: `${ticket.ticketNo} güncellendi`,
      managerTitle: `${ticket.ticketNo} not eklendi`,
      managerDescription: `${ticket.ticketNo} numaralı işe ${actor.fullName} not ekledi.`,
      assigneeTitle: `${ticket.ticketNo} not eklendi`,
      assigneeDescription: `${ticket.ticketNo} numaralı kayıt için yeni not eklendi.`,
    });
  });

  revalidateTicketPages();

  try {
    await notifyTicketParticipants({
      ticketId,
      actorName: actor.fullName ?? "Sistem",
      summary: operationNote,
    });
  } catch (error) {
    console.error("Ticket update notification email failed", { ticketId, actorId, error });
  }

  return {
    status: "success",
    message: "Güncelleme kaydedildi.",
  };
}

async function addTicketMaterial(formData: FormData): Promise<TicketActionState> {
  const ticketId = (formData.get("ticketId") as string | null)?.trim() ?? "";
  const parsed = ticketMaterialSchema.safeParse({
    name: formData.get("name"),
    category: formData.get("category"),
    quantity: formData.get("quantity"),
    unit: formData.get("unit"),
    note: formData.get("note") || "",
  });

  if (!ticketId || !parsed.success) {
    return {
      status: "error",
      message: parsed.success ? "Talep bilgisi eksik." : parsed.error.issues[0]?.message ?? "Malzeme bilgileri hatalı.",
    };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return { status: "error", message: "Oturum bulunamadı." };
  }

  const [actor, ticket] = await Promise.all([
    prisma.user.findUnique({
      where: { id: actorId },
      select: { id: true, fullName: true, role: true, isActive: true },
    }),
    prisma.ticket.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        ticketNo: true,
        status: true,
        assigneeId: true,
        requesterId: true,
        requester: { select: { fullName: true } },
        targetUnit: { select: { managerId: true } },
      },
    }),
  ]);

  if (!actor || !actor.isActive) {
    return { status: "error", message: "Bu işlem için yetkiniz yok." };
  }

  if (!ticket) {
    return { status: "error", message: "Talep bulunamadı." };
  }

  const canManageMaterials = actor.role === UserRole.DIRECTOR || ticket.assigneeId === actor.id;
  if (!canManageMaterials) {
    return { status: "error", message: "Bu talep için malzeme kaydı ekleme yetkiniz yok." };
  }

  if (ticket.status !== TicketStatus.IN_PROGRESS && ticket.status !== TicketStatus.WAITING) {
    return { status: "error", message: "Malzeme kaydı yalnızca işlemde veya beklemede olan taleplere eklenebilir." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.ticketMaterial.create({
      data: {
        ticketId,
        addedById: actor.id,
        name: parsed.data.name,
        category: parsed.data.category,
        quantity: new Prisma.Decimal(parsed.data.quantity),
        unit: parsed.data.unit,
        note: parsed.data.note || null,
      },
    });

    await tx.ticketEvent.create({
      data: {
        ticketId,
        actorId: actor.id,
        type: "TICKET_NOTE_ADDED",
        eventKey: "material.added",
        decisionKey: "material_added",
        fromStatus: ticket.status,
        toStatus: ticket.status,
        note: `${parsed.data.name} malzeme kaydı eklendi.`,
        visibility: TicketEventVisibility.INTERNAL,
      },
    });

    await createOperationalNotifications(tx, {
      ticketId,
      ticketNo: ticket.ticketNo,
      requesterId: ticket.requesterId,
      requesterName: ticket.requester.fullName,
      managerId: ticket.targetUnit?.managerId ?? null,
      actingUserName: actor.fullName ?? "Sistem",
      assigneeId: ticket.assigneeId,
      actionLabel: "malzeme ekledi",
      requesterTitle: `${ticket.ticketNo} işlem notu güncellendi`,
      requesterDescription: "Talebiniz üzerinde kullanılan malzeme bilgisi güncellendi.",
      managerTitle: `${ticket.ticketNo} malzeme kaydı eklendi`,
      managerDescription: `${ticket.ticketNo} numaralı kayda ${actor.fullName} malzeme girişi yaptı.`,
      assigneeTitle: `${ticket.ticketNo} malzeme kaydı eklendi`,
      assigneeDescription: `${ticket.ticketNo} numaralı kayda yeni malzeme eklendi.`,
    });
  });

  revalidateTicketPages();

  return {
    status: "success",
    message: "Malzeme kaydı eklendi.",
  };
}

async function saveTicketVehicleUsage(formData: FormData): Promise<TicketActionState> {
  const ticketId = (formData.get("ticketId") as string | null)?.trim() ?? "";
  const parsed = ticketVehicleUsageSchema.safeParse({
    vehicleUsed: formData.get("vehicleUsed"),
    arventoNode: formData.get("arventoNode"),
    arventoVehicleLabel: formData.get("arventoVehicleLabel"),
    entryAt: formData.get("entryAt"),
    exitAt: formData.get("exitAt"),
    note: formData.get("note") || "",
  });

  if (!ticketId || !parsed.success) {
    return {
      status: "error",
      message: parsed.success ? "Talep bilgisi eksik." : parsed.error.issues[0]?.message ?? "Araç kullanım bilgileri hatalı.",
    };
  }

  const vehicleUsed = parsed.data.vehicleUsed === "true";
  const arventoNode = parsed.data.arventoNode?.trim() || null;
  const arventoVehicleLabel = parsed.data.arventoVehicleLabel?.trim() || null;
  const entryAt = parsed.data.entryAt?.trim() ? new Date(parsed.data.entryAt) : null;
  const exitAt = parsed.data.exitAt?.trim() ? new Date(parsed.data.exitAt) : null;
  const usageDate = entryAt || exitAt || (vehicleUsed ? new Date() : null);

  if (vehicleUsed && !arventoNode) {
    return {
      status: "error",
      message: "Araç kullanıldıysa bir araç seçmelisiniz.",
    };
  }

  if (vehicleUsed && (!entryAt || !exitAt)) {
    return {
      status: "error",
      message: "Araç giriş ve çıkış saatlerini girin.",
    };
  }

  if (parsed.data.entryAt?.trim() && (entryAt === null || isNaN(entryAt.getTime()))) {
    return {
      status: "error",
      message: "Geçerli bir giriş saati girin.",
    };
  }

  if (parsed.data.exitAt?.trim() && (exitAt === null || isNaN(exitAt.getTime()))) {
    return {
      status: "error",
      message: "Geçerli bir çıkış saati girin.",
    };
  }

  if (entryAt && exitAt && entryAt.getTime() >= exitAt.getTime()) {
    return {
      status: "error",
      message: "Giriş saati teslim saatinden önce olmalıdır.",
    };
  }

  let vehicleStatusLastSeenAt: Date | null = null;
  if (vehicleUsed && arventoNode) {
    const arventoSettings = await getArventoSettings();
    if (!arventoSettings) {
      return {
        status: "error",
        message: "Araç verisi doğrulaması yapılamıyor.",
      };
    }

    const vehicleStatus = await getArventoVehicleStatus(arventoSettings, arventoNode);
    if (!vehicleStatus) {
      return {
        status: "error",
        message: "Seçilen aracın kayıtlı verisi alınamadı.",
      };
    }

    if (vehicleStatus.lastSeenAt) {
      const lastSeenAt = new Date(vehicleStatus.lastSeenAt);
      if (!isNaN(lastSeenAt.getTime())) {
        vehicleStatusLastSeenAt = lastSeenAt;
        const toleranceMs = 15 * 60 * 1000;
        if (exitAt && Math.abs(exitAt.getTime() - lastSeenAt.getTime()) > toleranceMs) {
          return {
            status: "error",
            message:
              "Girilen araç kullanım saatleri seçilen aracın verileriyle uyumsuz. Lütfen giriş/çıkış saatlerini 15 dakikalık sınır içinde tekrar kontrol edin.",
          };
        }
        if (entryAt && entryAt.getTime() > lastSeenAt.getTime() + toleranceMs) {
          return {
            status: "error",
            message:
              "Girilen araç kullanım saatleri seçilen aracın verileriyle uyumsuz. Lütfen giriş/çıkış saatlerini 15 dakikalık sınır içinde tekrar kontrol edin.",
          };
        }
      }
    }
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return { status: "error", message: "Oturum bulunamadı." };
  }

  const [actor, ticket] = await Promise.all([
    prisma.user.findUnique({
      where: { id: actorId },
      select: { id: true, fullName: true, role: true, isActive: true },
    }),
    prisma.ticket.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        ticketNo: true,
        status: true,
        assigneeId: true,
        requesterId: true,
        requester: { select: { fullName: true } },
        targetUnit: { select: { managerId: true } },
      },
    }),
  ]);

  if (!actor || !actor.isActive) {
    return { status: "error", message: "Bu işlem için yetkiniz yok." };
  }

  if (!ticket) {
    return { status: "error", message: "Talep bulunamadı." };
  }

  const canManageVehicleUsage = actor.role === UserRole.DIRECTOR || ticket.assigneeId === actor.id;
  if (!canManageVehicleUsage) {
    return { status: "error", message: "Bu talep için araç kullanımını kaydetme yetkiniz yok." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.ticketVehicleUsage.upsert({
      where: { ticketId },
      create: {
        ticketId,
        vehicleUsed,
        arventoNode,
        arventoVehicleLabel,
        usageDate,
        entryAt,
        exitAt,
        vehicleStatusLastSeenAt,
        note: parsed.data.note || null,
      },
      update: {
        vehicleUsed,
        arventoNode,
        arventoVehicleLabel,
        usageDate,
        entryAt,
        exitAt,
        vehicleStatusLastSeenAt,
        note: parsed.data.note || null,
      },
    });

    await tx.ticketEvent.create({
      data: {
        ticketId,
        actorId: actor.id,
        type: "TICKET_NOTE_ADDED",
        eventKey: "vehicle.usage.updated",
        decisionKey: "vehicle_usage_updated",
        fromStatus: ticket.status,
        toStatus: ticket.status,
        note: vehicleUsed
          ? `${arventoVehicleLabel ?? arventoNode} seçildi ve giriş/çıkış saatleri kaydedildi.`
          : "Araç kullanım bilgisi kaydedildi.",
        visibility: TicketEventVisibility.INTERNAL,
      },
    });

    await createOperationalNotifications(tx, {
      ticketId,
      ticketNo: ticket.ticketNo,
      requesterId: ticket.requesterId,
      requesterName: ticket.requester.fullName,
      managerId: ticket.targetUnit?.managerId ?? null,
      actingUserName: actor.fullName ?? "Sistem",
      assigneeId: ticket.assigneeId,
      actionLabel: "araç kullanım bilgisi kaydetti",
      requesterTitle: `${ticket.ticketNo} araç kullanım bilgisi güncellendi`,
      requesterDescription: "Talebiniz için araç kullanım durumu güncellendi.",
      managerTitle: `${ticket.ticketNo} araç kullanım bilgisi kaydedildi`,
      managerDescription: `${ticket.ticketNo} numaralı talepte ${actor.fullName} araç kullanım bilgisi girdi.`,
      assigneeTitle: `${ticket.ticketNo} araç kullanım bilgisi kaydedildi`,
      assigneeDescription: `${ticket.ticketNo} numaralı talepte araç kullanım durumu güncellendi.`,
    });
  });

  revalidateTicketPages();

  return {
    status: "success",
    message: "Araç kullanım bilgisi kaydedildi.",
  };
}

async function deleteTicketMaterial(formData: FormData): Promise<TicketActionState> {
  const materialId = (formData.get("materialId") as string | null)?.trim() ?? "";

  if (!materialId) {
    return { status: "error", message: "Silinecek malzeme bulunamadı." };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return { status: "error", message: "Oturum bulunamadı." };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, fullName: true, role: true, isActive: true },
  });

  if (!actor || !actor.isActive) {
    return { status: "error", message: "Bu işlem için yetkiniz yok." };
  }

  const material = await prisma.ticketMaterial.findUnique({
    where: { id: materialId },
    include: {
      ticket: {
        select: {
          id: true,
          ticketNo: true,
          status: true,
          assigneeId: true,
          requesterId: true,
          requester: { select: { fullName: true } },
          targetUnit: { select: { managerId: true } },
        },
      },
    },
  });

  if (!material) {
    return { status: "error", message: "Malzeme kaydı bulunamadı." };
  }

  const canManageMaterials = actor.role === UserRole.DIRECTOR || material.ticket.assigneeId === actor.id;
  if (!canManageMaterials) {
    return { status: "error", message: "Bu malzeme kaydını silme yetkiniz yok." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.ticketMaterial.delete({
      where: { id: materialId },
    });

    await tx.ticketEvent.create({
      data: {
        ticketId: material.ticket.id,
        actorId: actor.id,
        type: "TICKET_NOTE_ADDED",
        eventKey: "material.deleted",
        decisionKey: "material_deleted",
        fromStatus: material.ticket.status,
        toStatus: material.ticket.status,
        note: `${material.name} malzeme kaydı silindi.`,
        visibility: TicketEventVisibility.INTERNAL,
      },
    });

    await createOperationalNotifications(tx, {
      ticketId: material.ticket.id,
      ticketNo: material.ticket.ticketNo,
      requesterId: material.ticket.requesterId,
      requesterName: material.ticket.requester.fullName,
      managerId: material.ticket.targetUnit?.managerId ?? null,
      actingUserName: actor.fullName ?? "Sistem",
      assigneeId: material.ticket.assigneeId,
      actionLabel: "malzeme sildi",
      requesterTitle: `${material.ticket.ticketNo} işlem notu güncellendi`,
      requesterDescription: "Talebiniz üzerindeki malzeme kaydı güncellendi.",
      managerTitle: `${material.ticket.ticketNo} malzeme kaydı silindi`,
      managerDescription: `${material.ticket.ticketNo} numaralı kayıttan ${actor.fullName} malzeme kaydı kaldırdı.`,
      assigneeTitle: `${material.ticket.ticketNo} malzeme kaydı silindi`,
      assigneeDescription: `${material.ticket.ticketNo} numaralı kayıttan bir malzeme kaydı kaldırıldı.`,
    });
  });

  revalidateTicketPages();

  return {
    status: "success",
    message: "Malzeme kaydı silindi.",
  };
}

async function updateTicketUpdate(formData: FormData): Promise<TicketActionState> {
  const updateId = formData.get("updateId") as string;
  const note = (formData.get("note") as string | null)?.trim() ?? "";

  if (!updateId || !note) {
    return {
      status: "error",
      message: "Güncelleme ve metin zorunlu.",
    };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true },
  });

  if (!actor || !actor.isActive) {
    return {
      status: "error",
      message: "Bu işlem için yetkiniz yok.",
    };
  }

  const existingComment = await prisma.ticketComment.findUnique({
    where: { id: updateId },
    include: {
      ticket: {
        select: {
          id: true,
          status: true,
          requesterId: true,
          assigneeId: true,
        },
      },
    },
  });

  if (!existingComment) {
    return {
      status: "error",
      message: "Güncelleme bulunamadı.",
    };
  }

  const canManage =
    actor.role === UserRole.DIRECTOR ||
    actor.id === existingComment.authorId ||
    actor.id === existingComment.ticket.assigneeId;

  if (!canManage) {
    return {
      status: "error",
      message: "Bu güncellemeyi düzenleme yetkiniz yok.",
    };
  }

  await prisma.ticketComment.update({
    where: { id: updateId },
    data: { body: note },
  });

  await prisma.ticketEvent.create({
    data: {
      ticketId: existingComment.ticketId,
      actorId,
      type: "TICKET_NOTE_UPDATED",
      fromStatus: existingComment.ticket.status,
      toStatus: existingComment.ticket.status,
      note,
      visibility: existingComment.isInternal ? TicketEventVisibility.INTERNAL : TicketEventVisibility.PUBLIC,
    },
  });

  revalidateTicketPages();

  return {
    status: "success",
    message: "Güncelleme düzenlendi.",
  };
}

async function deleteTicketUpdate(formData: FormData): Promise<TicketActionState> {
  const updateId = formData.get("updateId") as string;

  if (!updateId) {
    return {
      status: "error",
      message: "Silinecek güncelleme bulunamadı.",
    };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return {
      status: "error",
      message: "Oturum bulunamadı.",
    };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true },
  });

  if (!actor || !actor.isActive) {
    return {
      status: "error",
      message: "Bu işlem için yetkiniz yok.",
    };
  }

  const existingComment = await prisma.ticketComment.findUnique({
    where: { id: updateId },
    include: {
      ticket: {
        select: {
          id: true,
          status: true,
          requesterId: true,
          assigneeId: true,
        },
      },
    },
  });

  if (!existingComment) {
    return {
      status: "error",
      message: "Güncelleme bulunamadı.",
    };
  }

  const canManage =
    actor.role === UserRole.DIRECTOR ||
    actor.id === existingComment.authorId ||
    actor.id === existingComment.ticket.assigneeId;

  if (!canManage) {
    return {
      status: "error",
      message: "Bu güncellemeyi silme yetkiniz yok.",
    };
  }

  await prisma.$transaction([
    prisma.ticketComment.delete({
      where: { id: updateId },
    }),
    prisma.ticketEvent.create({
      data: {
        ticketId: existingComment.ticketId,
        actorId,
        type: "TICKET_NOTE_DELETED",
        fromStatus: existingComment.ticket.status,
        toStatus: existingComment.ticket.status,
        note: existingComment.body,
        visibility: existingComment.isInternal ? TicketEventVisibility.INTERNAL : TicketEventVisibility.PUBLIC,
      },
    }),
  ]);

  revalidateTicketPages();

  return {
    status: "success",
    message: "Güncelleme silindi.",
  };
}

async function markLeaveGateExit(formData: FormData): Promise<TicketActionState> {
  const leaveRequestId = (formData.get("leaveRequestId") as string | null)?.trim() ?? "";

  if (!leaveRequestId) {
    return { status: "error", message: "İzin kaydı bulunamadı." };
  }

  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return { status: "error", message: "Oturum bulunamadı." };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: {
      id: true,
      fullName: true,
      isActive: true,
      unit: {
        select: {
          name: true,
        },
      },
    },
  });

  if (!actor || !actor.isActive || !canViewGateBoard(actor.unit?.name)) {
    return { status: "error", message: "Bu işlem için yetkiniz yok." };
  }

  const leaveRequest = await prisma.leaveRequest.findUnique({
    where: { id: leaveRequestId },
    select: {
      id: true,
      gateStatus: true,
      ticketId: true,
      ticket: {
        select: {
          requesterId: true,
          status: true,
        },
      },
    },
  });

  if (!leaveRequest) {
    return { status: "error", message: "İzin kaydı bulunamadı." };
  }

  if (leaveRequest.gateStatus === LeaveGateStatus.EXITED) {
    return { status: "error", message: "Personel zaten çıkış yapmış görünüyor." };
  }

  await prisma.leaveRequest.update({
    where: { id: leaveRequestId },
    data: {
      gateStatus: LeaveGateStatus.EXITED,
      gateExitedAt: new Date(),
      gateExitedById: actor.id,
    },
  });

  await prisma.ticketEvent.create({
    data: {
      ticketId: leaveRequest.ticketId,
      actorId: actor.id,
      type: "LEAVE_GATE_EXIT_MARKED",
      stepKey: "gate-exit",
      stepLabel: "Nizamiye çıkışı",
      decisionKey: "gate_exit_completed",
      fromStatus: leaveRequest.ticket.status,
      toStatus: leaveRequest.ticket.status,
      note: "Nizamiyeden çıkış yapıldı.",
      visibility: TicketEventVisibility.PUBLIC,
    },
  });

  revalidateTicketPages({ includeGate: true, includeHome: false });

  try {
    await notifyTicketParticipants({
      ticketId: leaveRequest.ticketId,
      actorName: actor.fullName ?? "Nizamiye",
      summary: "Personel nizamiye çıkışı yaptı.",
    });
  } catch (error) {
    console.error("Leave gate exit notification email failed", { leaveRequestId, actorId, error });
  }

  return { status: "success", message: "Personel çıkış yaptı olarak işaretlendi." };
}
