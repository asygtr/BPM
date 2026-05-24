"use server";

import { after } from "next/server";
import { Prisma, RequestClass, TicketAssignmentMode, TicketDocumentRelationType, TicketEventVisibility, TicketPriority, TicketStatus, UserRole } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthSession } from "@/lib/auth-options";
import { buildApprovalChain, resolveEffectiveApprovalChain } from "@/lib/approval-chain";
import { getGlobalAppSettings } from "@/lib/app-settings";
import { sendTicketCreatedNotification } from "@/lib/ticket-notifications";
import { createUserNotifications } from "@/lib/user-notifications";
import { createTicketServiceTargets } from "@/lib/service-targets";
import { initializeTicketWorkflowRuntime } from "@/lib/workflow-runtime";
import { allocateTicketNoFromTx, getAssignmentMode } from "@/lib/ticket-intake";
import {
  allocateManagedDocumentNoFromTx,
  hasDocumentRowContent,
  parseDocumentFieldSchemaJson,
  parseDocumentRowsJson,
  parseDocumentTableSchemaJson,
} from "@/lib/managed-documents";
import {
  getManagedDocumentTemplateByKey,
  summarizeManagedDocument,
  systemLetterheadOptions,
} from "@/lib/document-templates";

export type ManagedDocumentActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  documentId?: string;
  ticketId?: string;
};

const saveDocumentSchema = z.object({
  documentId: z.string().uuid().optional().or(z.literal("")),
  templateKey: z.string().trim().min(1, "Şablon seçin."),
  title: z.string().trim().min(3, "Belge başlığı girin.").max(160, "Belge başlığı çok uzun."),
  letterheadType: z.enum(["SYSTEM", "CUSTOM_UPLOAD"]),
  systemLetterheadKey: z.string().trim().optional().or(z.literal("")),
});

const processDocumentSchema = z.object({
  documentId: z.string().uuid("Belge seçin."),
  mode: z.enum(["NEW_TICKET", "ATTACH_TO_TICKET"]).default("NEW_TICKET"),
  issueTemplateId: z.coerce.number().int().positive("Süreç tipi seçin.").optional(),
  existingTicketId: z.string().uuid("Bağlanacak talebi seçin.").optional().or(z.literal("")),
  targetUnitId: z.string().trim().min(1, "Hedef departman seçin.").optional().or(z.literal("")),
  targetAssigneeId: z.string().uuid("Geçerli bir kullanıcı seçin.").optional().or(z.literal("")),
  note: z.string().trim().max(1000).optional(),
  priority: z.nativeEnum(TicketPriority).default(TicketPriority.MEDIUM),
});

export async function saveManagedDocumentAction(
  _prevState: ManagedDocumentActionState,
  formData: FormData,
): Promise<ManagedDocumentActionState> {
  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return { status: "error", message: "Oturum bulunamadı." };
  }

  const payload = saveDocumentSchema.safeParse({
    documentId: formData.get("documentId"),
    templateKey: formData.get("templateKey"),
    title: formData.get("title"),
    letterheadType: formData.get("letterheadType"),
    systemLetterheadKey: formData.get("systemLetterheadKey"),
  });

  if (!payload.success) {
    return { status: "error", message: payload.error.issues[0]?.message ?? "Form eksik veya hatalı." };
  }

  const template = getManagedDocumentTemplateByKey(payload.data.templateKey);
  if (!template) {
    return { status: "error", message: "Seçilen evrak şablonu bulunamadı." };
  }

  const fieldSchema = parseDocumentFieldSchemaJson(formData.get("fieldSchemaJson"));
  const tableSchema = parseDocumentTableSchemaJson(formData.get("tableSchemaJson"));

  if (fieldSchema.length === 0) {
    return { status: "error", message: "Belge alanları okunamadı." };
  }

  const fieldValues: Record<string, string> = {};
  for (const field of fieldSchema) {
    const raw = formData.get(`field:${field.key}`);
    const value = typeof raw === "string" ? raw.trim() : "";

    if (field.required && !value) {
      return { status: "error", message: `${field.label} alanı zorunlu.` };
    }

    fieldValues[field.key] = value;
  }

  const tableRows = parseDocumentRowsJson(formData.get("tableRowsJson"));
  if (tableSchema.length > 0 && !hasDocumentRowContent(tableRows)) {
    return { status: "error", message: "Tabloda en az bir satır bilgisi girin." };
  }

  const existingDocument =
    payload.data.documentId
      ? await prisma.managedDocument.findFirst({
          where: {
            id: payload.data.documentId,
            createdById: actorId,
          },
        })
      : null;

  if (payload.data.documentId && !existingDocument) {
    return { status: "error", message: "Düzenlenecek belge bulunamadı." };
  }

  if (existingDocument && existingDocument.status === "IN_PROCESS") {
    return { status: "error", message: "İşleme alınmış belge düzenlenemez." };
  }

  const upload = formData.get("letterheadFile");
  const uploadedFile = upload instanceof File && upload.size > 0 ? upload : null;
  const selectedLetterhead = systemLetterheadOptions.find((option) => option.key === payload.data.systemLetterheadKey) ?? null;

  let customLetterheadBytes = existingDocument?.customLetterheadBytes ?? null;
  let customLetterheadName = existingDocument?.customLetterheadName ?? null;
  let customLetterheadMimeType = existingDocument?.customLetterheadMimeType ?? null;

  if (uploadedFile) {
    if (!uploadedFile.name.toLocaleLowerCase("tr-TR").endsWith(".pdf")) {
      return { status: "error", message: "Yüklenen antet dosyası PDF olmalıdır." };
    }

    customLetterheadBytes = Buffer.from(await uploadedFile.arrayBuffer());
    customLetterheadName = uploadedFile.name;
    customLetterheadMimeType = "application/pdf";
  }

  if (payload.data.letterheadType === "CUSTOM_UPLOAD" && !customLetterheadBytes) {
    return { status: "error", message: "Özel antet seçildiğinde bir dosya yükleyin." };
  }

  const result = await prisma.$transaction(async (tx) => {
    const documentNo = existingDocument?.documentNo ?? (await allocateManagedDocumentNoFromTx(tx));

    const commonData = {
      title: payload.data.title,
      templateKey: template.key,
      templateLabel: template.label,
      department: template.department,
      status: existingDocument?.lastProcessedTicketId ? existingDocument.status : "READY",
      letterheadType: payload.data.letterheadType,
      systemLetterheadKey: payload.data.letterheadType === "SYSTEM" ? selectedLetterhead?.key ?? systemLetterheadOptions[0]?.key : null,
      customLetterheadName: payload.data.letterheadType === "CUSTOM_UPLOAD" ? customLetterheadName : null,
      customLetterheadMimeType: payload.data.letterheadType === "CUSTOM_UPLOAD" ? customLetterheadMimeType : null,
      customLetterheadBytes: payload.data.letterheadType === "CUSTOM_UPLOAD" ? customLetterheadBytes : null,
      fieldSchemaJson: fieldSchema,
      fieldValuesJson: fieldValues,
      tableSchemaJson: tableSchema,
      tableRowsJson: tableRows,
    };

    if (existingDocument) {
      const updated = await tx.managedDocument.update({
        where: { id: existingDocument.id },
        data: commonData,
      });

      return updated;
    }

    const created = await tx.managedDocument.create({
      data: {
        documentNo,
        createdById: actorId,
        ...commonData,
      },
    });

    return created;
  });

  revalidatePath("/request");
  revalidatePath("/request/documents");
  revalidatePath(`/documents/${result.id}`);

  return {
    status: "success",
    message: `${result.documentNo} oluşturuldu ve evrak havuzuna eklendi.`,
    documentId: result.id,
  };
}

async function ensureTicketDocumentLink(params: {
  tx: Prisma.TransactionClient;
  ticketId: string;
  documentId: string;
  relationType: TicketDocumentRelationType;
  attachedById: string;
  note?: string;
}) {
  await params.tx.ticketDocumentLink.upsert({
    where: {
      ticketId_documentId: {
        ticketId: params.ticketId,
        documentId: params.documentId,
      },
    },
    update: {
      relationType: params.relationType,
      attachedById: params.attachedById,
      note: params.note ?? null,
    },
    create: {
      ticketId: params.ticketId,
      documentId: params.documentId,
      relationType: params.relationType,
      attachedById: params.attachedById,
      note: params.note ?? null,
    },
  });
}

export async function createManagedDocumentProcessAction(
  _prevState: ManagedDocumentActionState,
  formData: FormData,
): Promise<ManagedDocumentActionState> {
  const session = await getAuthSession();
  const actorId = session?.user?.id;

  if (!actorId) {
    return { status: "error", message: "Oturum bulunamadı." };
  }

  const payload = processDocumentSchema.safeParse({
    documentId: formData.get("documentId"),
    mode: formData.get("mode") || "NEW_TICKET",
    issueTemplateId: formData.get("issueTemplateId"),
    existingTicketId: formData.get("existingTicketId"),
    targetUnitId: formData.get("targetUnitId"),
    targetAssigneeId: formData.get("targetAssigneeId"),
    note: formData.get("note") || undefined,
    priority: formData.get("priority") || TicketPriority.MEDIUM,
  });

  if (!payload.success) {
    return { status: "error", message: payload.error.issues[0]?.message ?? "Form eksik veya hatalı." };
  }

  const requester = await prisma.user.findUnique({
    where: { id: actorId },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      unit: {
        select: {
          id: true,
          name: true,
          managerId: true,
          manager: {
            select: { fullName: true },
          },
          managerApproverId: true,
          managerApprover: {
            select: { fullName: true },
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
    return { status: "error", message: "Kullanıcı bulunamadı." };
  }

  const [document, issueTemplate, globalSettings, existingTicket] = await Promise.all([
    prisma.managedDocument.findFirst({
      where: {
        id: payload.data.documentId,
        createdById: actorId,
      },
    }),
    payload.data.mode === "NEW_TICKET" && payload.data.issueTemplateId
      ? prisma.issueTemplate.findUnique({
          where: { id: payload.data.issueTemplateId },
          include: {
            approvalSteps: {
              orderBy: { sortOrder: "asc" },
            },
          },
        })
      : Promise.resolve(null),
    getGlobalAppSettings(),
    payload.data.mode === "ATTACH_TO_TICKET" && payload.data.existingTicketId
      ? prisma.ticket.findFirst({
          where: {
            id: payload.data.existingTicketId,
            parentTicketId: null,
            status: {
              notIn: [TicketStatus.CLOSED, TicketStatus.REJECTED],
            },
            OR: [
              { requesterId: actorId },
              { originalRequesterId: actorId },
            ],
          },
          select: {
            id: true,
            ticketNo: true,
            requesterId: true,
            originalRequesterId: true,
            assigneeId: true,
            targetUnitId: true,
          },
        })
      : Promise.resolve(null),
  ]);

  if (!document) {
    return { status: "error", message: "İşleme alınacak belge bulunamadı." };
  }

  if (payload.data.mode === "NEW_TICKET" && !issueTemplate) {
    return { status: "error", message: "Seçilen süreç tipi bulunamadı." };
  }

  if (payload.data.mode === "ATTACH_TO_TICKET" && !existingTicket) {
    return { status: "error", message: "Belgenin bağlanacağı açık talep bulunamadı." };
  }

  const targetUnit =
    payload.data.mode === "NEW_TICKET" &&
    payload.data.targetUnitId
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

  if (
    payload.data.mode === "NEW_TICKET" &&
    issueTemplate &&
    (issueTemplate.requestClass === RequestClass.REQUEST || issueTemplate.requestClass === RequestClass.TASK) &&
    !targetUnit
  ) {
    return { status: "error", message: "Hedef departman seçin." };
  }

  if (payload.data.mode === "NEW_TICKET" && payload.data.targetAssigneeId && !targetUnit?.members.some((member) => member.id === payload.data.targetAssigneeId)) {
    return { status: "error", message: "Seçilen kullanıcı hedef departmanda bulunmuyor." };
  }

  if (payload.data.mode === "ATTACH_TO_TICKET") {
    const targetTicket = existingTicket;

    if (!targetTicket) {
      return { status: "error", message: "Belgenin bağlanacağı açık talep bulunamadı." };
    }

    try {
      await prisma.$transaction(async (tx) => {
        const existingLink = await tx.ticketDocumentLink.findUnique({
          where: {
            ticketId_documentId: {
              ticketId: targetTicket.id,
              documentId: document.id,
            },
          },
        });

        if (existingLink) {
          throw new Error("DOCUMENT_ALREADY_LINKED");
        }

        await ensureTicketDocumentLink({
          tx,
          ticketId: targetTicket.id,
          documentId: document.id,
          relationType: TicketDocumentRelationType.ATTACHMENT,
          attachedById: requester.id,
          note: payload.data.note,
        });

        await tx.managedDocument.update({
          where: { id: document.id },
          data: {
            status: "IN_PROCESS",
            lastProcessedTicketId: targetTicket.id,
          },
        });

        await tx.ticketEvent.create({
          data: {
            ticketId: targetTicket.id,
            actorId: requester.id,
            type: "TICKET_STATUS_CHANGED",
            stepKey: "document-attachment",
            stepLabel: "Evrak Eklendi",
            decisionKey: "document_attached",
            isSystem: false,
            visibility: TicketEventVisibility.PUBLIC,
            note: `${document.documentNo} numaralı evrak bu talebe eklendi.${payload.data.note ? ` Not: ${payload.data.note}` : ""}`,
          },
        });

        await createUserNotifications(tx, [
          {
            userId: requester.id,
            ticketId: targetTicket.id,
            title: `${document.documentNo} talebe eklendi`,
            description: `${targetTicket.ticketNo} kaydına evrak iliştirildi.`,
            href: `/tickets?ticket=${targetTicket.id}`,
          },
          {
            userId: targetTicket.assigneeId,
            ticketId: targetTicket.id,
            title: `${targetTicket.ticketNo} için yeni evrak`,
            description: `${requester.fullName} tarafından ${document.documentNo} numaralı evrak kayda eklendi.`,
            href: `/incoming-tickets?ticket=${targetTicket.id}`,
          },
        ]);
      });
    } catch (error) {
      if (error instanceof Error && error.message === "DOCUMENT_ALREADY_LINKED") {
        return { status: "error", message: "Bu evrak seçilen talebe zaten bağlı." };
      }

      console.error("Managed document attach failed", {
        actorId,
        documentId: payload.data.documentId,
        existingTicketId: targetTicket.id,
        error,
      });

      return { status: "error", message: "Evrak mevcut talebe bağlanırken bir hata oluştu." };
    }

    revalidatePath("/request");
    revalidatePath("/request/documents");
    revalidatePath("/tickets");
    revalidatePath("/incoming-tickets");
    revalidatePath(`/documents/${document.id}`);

    return {
      status: "success",
      message: `${document.documentNo}, ${targetTicket.ticketNo} talebine eklendi.`,
      documentId: document.id,
      ticketId: targetTicket.id,
    };
  }

  const selectedIssueTemplate = issueTemplate!;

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
    orderBy: [{ createdAt: "asc" }],
  });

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

  const templateAllowsApproval = selectedIssueTemplate.requiresApproval && selectedIssueTemplate.requestClass !== RequestClass.INCIDENT;
  const effectiveApprovalChain = templateAllowsApproval
    ? resolveEffectiveApprovalChain({
        availableChain: approvalChain,
        configuredRoles: selectedIssueTemplate.approvalSteps.map((step) => step.role),
        approvalLevels: selectedIssueTemplate.approvalLevels,
        templateSlug: selectedIssueTemplate.slug,
      })
    : [];

  const requiresApproval = effectiveApprovalChain.length > 0;
  const assignmentMode = getAssignmentMode({
    isLeaveRequest: false,
    targetUnitId: payload.data.targetUnitId || null,
    targetAssigneeId: payload.data.targetAssigneeId || null,
  });
  const directTargetAssigneeId = payload.data.targetAssigneeId || selectedIssueTemplate.defaultAssigneeId || null;
  const targetAssigneeId =
    assignmentMode === TicketAssignmentMode.DIRECT
      ? directTargetAssigneeId || targetUnit?.managerId || fallbackWorker?.id || null
      : null;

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

  let ticketId = "";
  let ticketNoForMessage = "";

  try {
    await prisma.$transaction(async (tx) => {
      const ticketNo = await allocateTicketNoFromTx(tx);
      ticketNoForMessage = ticketNo;

      const createdTicket = await tx.ticket.create({
        data: {
          ticketNo,
          title: `${document.templateLabel}: ${document.title}`,
          requesterId: requester.id,
          originalRequesterId: requester.id,
          assigneeId: finalAssigneeId,
          targetAssigneeId,
          targetUnitId: payload.data.targetUnitId || null,
          issueGroupId: selectedIssueTemplate.groupId,
          issueTemplateId: selectedIssueTemplate.id,
          description: `${summarizeManagedDocument({
            templateLabel: document.templateLabel,
            title: document.title,
            documentNo: document.documentNo,
            fieldSchema:
              Array.isArray(document.fieldSchemaJson) ? (document.fieldSchemaJson as never[]) : [],
            fieldValues:
              document.fieldValuesJson && typeof document.fieldValuesJson === "object" && !Array.isArray(document.fieldValuesJson)
                ? Object.fromEntries(Object.entries(document.fieldValuesJson as Record<string, unknown>).map(([key, value]) => [key, typeof value === "string" ? value : ""]))
                : {},
          })}${payload.data.note ? `\n\nİşlem notu: ${payload.data.note}` : ""}`,
          priority: payload.data.priority,
          status: initialStatus,
          assignmentMode,
          source: "document",
          managedDocumentId: document.id,
          approvalLevelCurrent: requiresApproval ? 1 : 0,
          approvalLevelRequired: effectiveApprovalChain.length,
          events: {
            create: {
              actorId: requester.id,
              type: "TICKET_CREATED",
              stepKey: requiresApproval ? "approval-1" : "work-processing",
              stepLabel: requiresApproval ? effectiveApprovalChain[0]?.label ?? "Onay" : "İşlem",
              decisionKey: requiresApproval ? "approval_required" : "direct_assignment",
              toStatus: initialStatus,
              isSystem: true,
              visibility: TicketEventVisibility.PUBLIC,
              note: `${document.documentNo} numaralı evrak işleme alındı.`,
            },
          },
        },
      });

      ticketId = createdTicket.id;

      await ensureTicketDocumentLink({
        tx,
        ticketId: createdTicket.id,
        documentId: document.id,
        relationType: TicketDocumentRelationType.PRIMARY,
        attachedById: requester.id,
        note: payload.data.note,
      });

      await initializeTicketWorkflowRuntime(tx, {
        ticketId: createdTicket.id,
        createdAt: createdTicket.createdAt,
        priority: payload.data.priority,
        requestClass: selectedIssueTemplate.requestClass,
        templateSlug: selectedIssueTemplate.slug,
        isLeaveRequest: false,
        targetAssigneeId,
        approvalSteps: effectiveApprovalChain.map((step) => ({
          role: step.role,
          approverId: step.approverId,
          label: step.label,
        })),
        template: {
          id: selectedIssueTemplate.id,
          slug: selectedIssueTemplate.slug,
          title: selectedIssueTemplate.title,
          requestClass: selectedIssueTemplate.requestClass,
          requiresApproval: templateAllowsApproval,
          defaultWorkflowDefinitionId: selectedIssueTemplate.defaultWorkflowDefinitionId,
          discoveryRequired: selectedIssueTemplate.discoveryRequired,
          intakeSchemaJson: selectedIssueTemplate.intakeSchemaJson,
        },
      });

      await createTicketServiceTargets(tx, {
        ticketId: createdTicket.id,
        startedAt: createdTicket.createdAt,
        targetUnitId: payload.data.targetUnitId || null,
        issueTemplateId: selectedIssueTemplate.id,
        requestClass: selectedIssueTemplate.requestClass,
        priority: payload.data.priority,
      });

      await tx.managedDocument.update({
        where: { id: document.id },
        data: {
          status: "IN_PROCESS",
          lastProcessedTicketId: createdTicket.id,
        },
      });

      await createUserNotifications(tx, [
        {
          userId: requester.id,
          ticketId: createdTicket.id,
          title: `${ticketNo} oluşturuldu`,
          description: `${document.documentNo} numaralı evrak işleme alındı.`,
          href: `/tickets?ticket=${createdTicket.id}`,
        },
        {
          userId: finalAssigneeId,
          ticketId: createdTicket.id,
          title: `${ticketNo} size geldi`,
          description: `${requester.fullName} tarafından gönderilen evrak kaydı değerlendirmenizi bekliyor.`,
          href: `/incoming-tickets?ticket=${createdTicket.id}`,
        },
        {
          userId:
            assignmentMode === TicketAssignmentMode.UNIT_QUEUE
              ? targetUnit?.managerId ?? null
              : null,
          ticketId: createdTicket.id,
          title: `${ticketNo} birim iş listesine geldi`,
          description: `${requester.fullName} tarafından gönderilen evrak kayıt işlemi ekip değerlendirmesini bekliyor.`,
          href: `/incoming-tickets?ticket=${createdTicket.id}`,
        },
      ]);
    });
  } catch (error) {
    console.error("Managed document process creation failed", {
      actorId,
      documentId: payload.data.documentId,
      error,
    });

    return { status: "error", message: "Evrak işleme alınırken bir hata oluştu." };
  }

  if (requester.email || (finalAssignee?.isActive && finalAssignee.email)) {
    const notificationPayload = {
      ticketNo: ticketNoForMessage,
      title: `${document.templateLabel}: ${document.title}`,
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
      targetUnitName: targetUnit?.name ?? null,
      requiresApproval,
    } as const;

    after(async () => {
      try {
        await sendTicketCreatedNotification(notificationPayload);
      } catch (error) {
        console.error("Managed document notification email failed", {
          actorId,
          documentId: payload.data.documentId,
          error,
        });
      }
    });
  }

  revalidatePath("/request");
  revalidatePath("/request/documents");
  revalidatePath("/tickets");
  revalidatePath("/incoming-tickets");
  revalidatePath(`/documents/${document.id}`);

  return {
    status: "success",
    message: `${document.documentNo} işleme alındı.`,
    documentId: document.id,
    ticketId,
  };
}
