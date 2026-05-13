"use server";

import { LeaveDuration, LeaveGateStatus, LeaveType, Prisma, TicketAssignmentMode, TicketBusinessStatus, TicketEventVisibility, TicketPriority, TicketRequestModel, TicketStatus, UserRole } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthSession } from "@/lib/auth-options";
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
import { sendTicketActivityNotification, sendTicketCreatedNotification } from "@/lib/ticket-notifications";
import { createUserNotifications } from "@/lib/user-notifications";
import { getOwnershipCooldownState, TICKET_OWNERSHIP_COOLDOWN_MINUTES } from "@/lib/ticket-ownership";
import { initializeTicketWorkflowRuntime } from "@/lib/workflow-runtime";
import { extractAssessmentAnswers, submitAssessmentAnswers } from "@/lib/workflow-runtime/assessment-service";
import { releaseDependentTasksForProcessStep } from "@/lib/workflow-runtime/dependency-service";
import { activateWorkflowTransitions } from "@/lib/workflow-runtime/transition-service";

async function allocateTicketNoFromTx(tx: Prisma.TransactionClient) {
  const [latestTicket, counter] = await Promise.all([
    tx.ticket.findFirst({
      select: { ticketNo: true },
      orderBy: { ticketNo: "desc" },
    }),
    tx.ticketCounter.upsert({
      where: { key: "TICKET" },
      update: {},
      create: {
        key: "TICKET",
        value: 0,
      },
    }),
  ]);

  const latestIssuedNo = latestTicket?.ticketNo
    ? Number.parseInt(latestTicket.ticketNo.replace("TKT-", ""), 10) || 0
    : 0;
  const nextValue = Math.max(counter.value, latestIssuedNo) + 1;

  await tx.ticketCounter.update({
    where: { key: "TICKET" },
    data: { value: nextValue },
  });

  return `TKT-${String(nextValue).padStart(4, "0")}`;
}

async function allocateTicketNo() {
  return prisma.$transaction(async (tx) => {
    return allocateTicketNoFromTx(tx);
  });
}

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

type IntakeFieldDefinition = {
  key: string;
  label?: string;
  type?: string;
  required?: boolean;
};

function parseJsonRecord(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, Prisma.JsonValue>;
}

function getIntakeFieldDefinitions(schema: Prisma.JsonValue | null | undefined): IntakeFieldDefinition[] {
  const record = parseJsonRecord(schema);
  const fields = record?.fields;
  if (!Array.isArray(fields)) {
    return [];
  }

  const definitions: IntakeFieldDefinition[] = [];

  for (const field of fields) {
    if (!field || typeof field !== "object" || Array.isArray(field)) {
      continue;
    }

    const normalized = field as Record<string, Prisma.JsonValue>;
    const key = typeof normalized.key === "string" ? normalized.key.trim() : "";
    if (!key) {
      continue;
    }

    definitions.push({
      key,
      label: typeof normalized.label === "string" ? normalized.label : undefined,
      type: typeof normalized.type === "string" ? normalized.type : undefined,
      required: Boolean(normalized.required),
    });
  }

  return definitions;
}

function parseIntakeFieldValue(raw: string, type: string | undefined) {
  const trimmed = raw.trim();

  if (!trimmed) {
    return "";
  }

  if (type === "boolean") {
    return trimmed === "true";
  }

  if (type === "number") {
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) ? numeric : trimmed;
  }

  return trimmed;
}

function extractIntakeData(formData: FormData, schema: Prisma.JsonValue | null | undefined) {
  const fieldDefinitions = getIntakeFieldDefinitions(schema);
  if (fieldDefinitions.length === 0) {
    return {
      intakeData: null as Prisma.InputJsonValue | null,
      errorMessage: null as string | null,
    };
  }

  const intakeData: Record<string, string | boolean | number> = {};

  for (const field of fieldDefinitions) {
    const rawValue = formData.get(`intake:${field.key}`);
    const normalized = typeof rawValue === "string" ? rawValue.trim() : "";

    if (field.required && !normalized) {
      return {
        intakeData: null,
        errorMessage: `${field.label ?? field.key} alanı zorunlu.`,
      };
    }

    if (!normalized) {
      continue;
    }

    intakeData[field.key] = parseIntakeFieldValue(normalized, field.type);
  }

  return {
    intakeData: Object.keys(intakeData).length > 0 ? (intakeData as Prisma.InputJsonValue) : null,
    errorMessage: null,
  };
}

export type TicketActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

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

function getAssignmentMode(params: {
  isLeaveRequest: boolean;
  targetUnitId?: string | null;
  targetAssigneeId?: string | null;
}) {
  if (params.isLeaveRequest) {
    return TicketAssignmentMode.UNIT_QUEUE;
  }

  if (params.targetUnitId && !params.targetAssigneeId) {
    return TicketAssignmentMode.UNIT_QUEUE;
  }

  return TicketAssignmentMode.DIRECT;
}

async function notifyTicketParticipants(params: {
  ticketId: string;
  actorName: string;
  summary: string;
}) {
  const ticket = await prisma.ticket.findUnique({
    where: { id: params.ticketId },
    select: {
      ticketNo: true,
      title: true,
      customIssueText: true,
      status: true,
      requester: {
        select: {
          fullName: true,
          email: true,
        },
      },
      assignee: {
        select: {
          fullName: true,
          email: true,
        },
      },
    },
  });

  if (!ticket) {
    return;
  }

  await sendTicketActivityNotification({
    ticketNo: ticket.ticketNo,
    title: ticket.customIssueText || ticket.title,
    status: ticket.status,
    actorName: params.actorName,
    summary: params.summary,
    requester: ticket.requester,
    assignee: ticket.assignee,
  });
}

async function resolveOperationTypeLabel(code: string | null | undefined) {
  const normalizedCode = code?.trim() ?? "";
  if (!normalizedCode) {
    return null;
  }

  const operationType = await prisma.operationType.findUnique({
    where: { code: normalizedCode },
    select: { label: true },
  });

  return operationType?.label ?? normalizedCode;
}

async function createOperationalNotifications(tx: Prisma.TransactionClient, params: {
  ticketId: string;
  ticketNo: string;
  targetUnitId?: string | null;
  requesterId: string;
  requesterName: string;
  managerId?: string | null;
  actingUserName: string;
  assigneeId?: string | null;
  actionLabel: string;
  requesterDescription: string;
  managerDescription?: string;
  assigneeDescription?: string;
  requesterTitle?: string;
  managerTitle?: string;
  assigneeTitle?: string;
}) {
  await createUserNotifications(tx, [
    {
      userId: params.requesterId,
      ticketId: params.ticketId,
      title: params.requesterTitle ?? `${params.ticketNo} güncellendi`,
      description: params.requesterDescription,
      href: `/tickets?ticket=${params.ticketId}`,
    },
    {
      userId: params.managerId,
      ticketId: params.ticketId,
      title: params.managerTitle ?? `${params.ticketNo} ${params.actionLabel}`,
      description: params.managerDescription ?? `${params.actingUserName} kayıt üzerinde işlem yaptı.`,
      href: `/incoming-tickets?ticket=${params.ticketId}`,
    },
    {
      userId: params.assigneeId,
      ticketId: params.ticketId,
      title: params.assigneeTitle ?? `${params.ticketNo} size geldi`,
      description: params.assigneeDescription ?? `${params.actingUserName} kayıtla ilgili bir işlem yaptı.`,
      href: `/incoming-tickets?ticket=${params.ticketId}`,
    },
  ]);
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

  const payload = createTicketSchema.safeParse({
    requesterId: sessionUserId,
    targetUnitId: formData.get("targetUnitId"),
    targetAssigneeId: formData.get("targetAssigneeId"),
    issueGroupId: formData.get("issueGroupId"),
    issueTemplateId: formData.get("issueTemplateId"),
    customIssueText: formData.get("customIssueText") || undefined,
    description: formData.get("description") || undefined,
    priority: formData.get("priority") || TicketPriority.MEDIUM,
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
    const requiresTargetUnit = template.requestClass === "REQUEST" || template.requestClass === "TASK";
    const isLeaveRequest = template.slug === "izin-talebi";
    const { intakeData, errorMessage: intakeError } = extractIntakeData(formData, template.intakeSchemaJson);

    if (intakeError) {
      return {
        status: "error",
        message: intakeError,
      };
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
    const totalDays = payload.data.leaveDuration === LeaveDuration.HALF_DAY ? 0.5 : dayCount;

    if (payload.data.leaveDuration === LeaveDuration.HALF_DAY && dayCount !== 1) {
      return {
        status: "error",
        message: "Yarım gün izin yalnızca tek gün için seçilebilir.",
      };
    }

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

  const ticketNo = await allocateTicketNo();
  const title = requiresCustomIssue ? payload.data.customIssueText ?? template.title : template.title;

  const targetUnit = !isLeaveRequest && payload.data.targetUnitId
    ? await prisma.unit.findUnique({
        where: { id: payload.data.targetUnitId },
        include: {
          members: {
            where: { isActive: true },
            select: { id: true },
          },
        },
      })
    : null;

  if (!isLeaveRequest && payload.data.targetUnitId && !targetUnit) {
    return {
      status: "error",
      message: "Seçilen departman bulunamadı.",
    };
  }

  if (
    !isLeaveRequest &&
    payload.data.targetAssigneeId &&
    !targetUnit?.members.some((member) => member.id === payload.data.targetAssigneeId)
  ) {
    return {
      status: "error",
      message: "Seçilen kullanıcı hedef departmanda bulunmuyor.",
    };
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
    targetUnitId: isLeaveRequest ? hrUnit?.id ?? null : payload.data.targetUnitId || null,
    targetAssigneeId: payload.data.targetAssigneeId || null,
  });
  const directTargetAssigneeId = isLeaveRequest
    ? null
    : payload.data.targetAssigneeId || template.defaultAssigneeId || null;
  const targetAssigneeId =
    assignmentMode === TicketAssignmentMode.DIRECT
      ? directTargetAssigneeId || targetUnit?.managerId || fallbackWorker?.id || null
      : null;
  const effectiveApprovalChain = template.requiresApproval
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

  const ticketNoForMessage = ticketNo;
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
      const createdTicket = await tx.ticket.create({
      data: {
        ticketNo,
        title,
        requesterId: payload.data.requesterId,
        originalRequesterId: payload.data.requesterId,
        assigneeId: finalAssigneeId,
        targetAssigneeId,
        targetUnitId: isLeaveRequest ? hrUnit?.id ?? null : payload.data.targetUnitId || null,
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
          requiresApproval: template.requiresApproval,
          defaultWorkflowDefinitionId: template.defaultWorkflowDefinitionId,
          discoveryRequired: template.discoveryRequired,
          intakeSchemaJson: template.intakeSchemaJson,
        },
      });

      await createUserNotifications(tx, [
        {
          userId: payload.data.requesterId,
          ticketId: createdTicket.id,
          title: `${ticketNo} oluşturuldu`,
          description:
            assignmentMode === TicketAssignmentMode.UNIT_QUEUE
              ? "Talebiniz ilgili birimin iş listesine iletildi."
              : "Talebiniz ilgili sorumluya iletildi.",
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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

  if (requester.email || (finalAssignee?.isActive && finalAssignee.email)) {
    try {
      await sendTicketCreatedNotification({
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
      });
    } catch (error) {
      console.error("Ticket notification email failed", {
        ticketNo: ticketNoForMessage,
        assigneeId: finalAssignee?.id ?? null,
        error,
      });
    }
  }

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

export async function addTicketUpdateAction(
  _prevState: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  return addTicketUpdate(formData);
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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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
      message: `Bu kayit icin yeniden sahiplenme islemi ${TICKET_OWNERSHIP_COOLDOWN_MINUTES} dakika dolmadan yapilamaz. Tekrar deneyebileceginiz saat: ${formatTicketActionTime(cooldownState.expiresAt)}.`,
    };
  }

  const canClaim =
    ticket.assignmentMode === TicketAssignmentMode.UNIT_QUEUE &&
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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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
      message: `Bu kayit icin yeniden listeye birakma islemi ${TICKET_OWNERSHIP_COOLDOWN_MINUTES} dakika dolmadan yapilamaz. Tekrar deneyebileceginiz saat: ${formatTicketActionTime(cooldownState.expiresAt)}.`,
    };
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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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
  });

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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
      message: "Sadece size atanmis talebi yonetebilirsiniz.",
    };
  }

  if (waitingForDelegatedUnits) {
    return {
      status: "error",
      message: "Ana talep, alt talepler tamamlanana kadar diger birimlerden gelecek sonucu bekliyor.",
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
      message: "Cozumu tamamlandi olarak isaretlemek icin islem tipi ve aciklama girin.",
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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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
            ? "Alt talepler tamamlandi, ana talep yeniden ilgili birimin aktif is listesine alindi."
            : "Ana talep, diger birimlerde yurutulen alt taleplerin sonucunu bekliyor.",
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
      message: "Talep ve en az bir birim secmelisiniz.",
    };
  }

  if (submittedUnitIds.length !== submittedNotes.length) {
    return {
      status: "error",
      message: "Alt talep satirlari eksik kaydedilmis gorunuyor. Lutfen tekrar deneyin.",
    };
  }

  const delegationEntries = submittedUnitIds.map((unitId, index) => ({
    unitId,
    note: submittedNotes[index] ?? "",
  }));

  if (delegationEntries.some((entry) => !entry.note)) {
    return {
      status: "error",
      message: "Her alt talep icin aciklama girmelisiniz.",
    };
  }

  if (new Set(delegationEntries.map((entry) => entry.unitId)).size !== delegationEntries.length) {
    return {
      status: "error",
      message: "Ayni birim icin birden fazla alt talep gonderilemez.",
    };
  }

  const unitNotes = new Map(delegationEntries.map((entry) => [entry.unitId, entry.note] as const));

  const session = await getAuthSession();
  const actorId = session?.user?.id;
  if (!actorId) {
    return {
      status: "error",
      message: "Oturum bulunamadi.",
    };
  }

  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { id: true, fullName: true, role: true, isActive: true },
  });

  if (!actor || !actor.isActive) {
    return {
      status: "error",
      message: "Bu islem icin yetkiniz yok.",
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
    },
  });

  if (!ticket) {
    return {
      status: "error",
      message: "Talep bulunamadi.",
    };
  }

  const canOperate = actor.role === UserRole.DIRECTOR || ticket.assigneeId === actor.id;
  if (!canOperate) {
    return {
      status: "error",
      message: "Sadece size atanmis talebi birimlere dagitabilirsiniz.",
    };
  }

  if (ticket.parentTicketId) {
    return {
      status: "error",
      message: "Alt talepler tekrar bolunemez.",
    };
  }

  if (ticket.businessStatus === TicketBusinessStatus.WAITING_EXTERNAL) {
    return {
      status: "error",
      message: "Bu ana talep zaten diger birimlerden sonuc bekliyor.",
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
      message: "Secilen birimler icin zaten acik alt talep bulunuyor.",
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
      message: "Secilen birimlerden biri bulunamadi.",
    };
  }

  await prisma.$transaction(async (tx) => {
    for (const unit of units) {
      const childTicketNo = await allocateTicketNoFromTx(tx);
      const unitNote = unitNotes.get(unit.id) ?? "";
      await tx.ticket.create({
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
                ? `${unit.name} birimi icin alt talep olusturuldu. Not: ${unitNote}`
                : `${unit.name} birimi icin alt talep olusturuldu.`,
              visibility: TicketEventVisibility.INTERNAL,
              isSystem: true,
            },
          },
        },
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
            note: `${units.map((unit) => unit.name).join(", ")} birimlerine alt talep gonderildi. Ana talep diger birimlerden sonuc bekliyor.`,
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
      actionLabel: "birimlere dagitti",
      requesterTitle: `${ticket.ticketNo} alt taleplere ayrildi`,
      requesterDescription: "Talebiniz ilgili birimlere alt talepler olarak gonderildi.",
      assigneeTitle: `${ticket.ticketNo} alt taleplere ayrildi`,
      assigneeDescription: `${ticket.ticketNo} numarali ana talep diger birimlerden sonuc bekliyor.`,
    });
  });

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

  return {
    status: "success",
    message: "Talep ilgili birimlere alt talepler olarak dagitildi.",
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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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

  await prisma.ticket.update({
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

  await prisma.$transaction(async (tx) => {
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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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

  revalidatePath("/");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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

  revalidatePath("/gate");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");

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
