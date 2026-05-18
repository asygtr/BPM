import { RequestClass, TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getManagedDocumentTemplates, systemLetterheadOptions } from "@/lib/document-templates";
import { readFieldSchemaJson, readFieldValuesJson, readRowsJson, readTableSchemaJson } from "@/lib/managed-documents";

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  }).format(date);
}

function getRequestClassLabel(requestClass: RequestClass) {
  return (
    {
      INCIDENT: "Arıza",
      REQUEST: "Talep",
      TASK: "İş",
    }[requestClass] ?? requestClass
  );
}

export async function getRequestDocumentWorkspaceData(currentUserId: string) {
  const templates = getManagedDocumentTemplates();
  const processSlugs = Array.from(new Set(templates.flatMap((template) => template.processTemplateSlugs)));

  const [documents, units, issueTemplates, existingTickets] = await Promise.all([
    prisma.managedDocument.findMany({
      where: {
        createdById: currentUserId,
      },
      select: {
        id: true,
        documentNo: true,
        title: true,
        templateKey: true,
        templateLabel: true,
        department: true,
        status: true,
        updatedAt: true,
        fieldSchemaJson: true,
        fieldValuesJson: true,
        tableSchemaJson: true,
        tableRowsJson: true,
        letterheadType: true,
        systemLetterheadKey: true,
        customLetterheadName: true,
        lastProcessedTicketId: true,
        lastProcessedTicket: {
          select: {
            ticketNo: true,
          },
        },
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.unit.findMany({
      include: {
        members: {
          where: { isActive: true },
          select: {
            id: true,
            fullName: true,
          },
          orderBy: { fullName: "asc" },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.issueTemplate.findMany({
      where: {
        slug: {
          in: processSlugs,
        },
      },
      select: {
        id: true,
        slug: true,
        title: true,
        requestClass: true,
        requiresApproval: true,
      },
      orderBy: [{ title: "asc" }],
    }),
    prisma.ticket.findMany({
      where: {
        parentTicketId: null,
        status: {
          notIn: [TicketStatus.CLOSED, TicketStatus.REJECTED],
        },
        OR: [
          { originalRequesterId: currentUserId },
          {
            AND: [
              { originalRequesterId: null },
              { requesterId: currentUserId },
            ],
          },
        ],
      },
      select: {
        id: true,
        ticketNo: true,
        title: true,
        status: true,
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
      },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
    }),
  ]);

  return {
    templates,
    letterheads: systemLetterheadOptions,
    documents: documents.map((document) => ({
      id: document.id,
      documentNo: document.documentNo,
      title: document.title,
      templateKey: document.templateKey,
      templateLabel: document.templateLabel,
      department: document.department,
      status: document.status,
      updatedAt: formatDate(document.updatedAt),
      fieldSchema: readFieldSchemaJson(document.fieldSchemaJson),
      fieldValues: readFieldValuesJson(document.fieldValuesJson),
      tableSchema: readTableSchemaJson(document.tableSchemaJson),
      tableRows: readRowsJson(document.tableRowsJson),
      letterheadType: document.letterheadType,
      systemLetterheadKey: document.systemLetterheadKey,
      customLetterheadName: document.customLetterheadName,
      lastProcessedTicketId: document.lastProcessedTicketId,
      lastProcessedTicketNo: document.lastProcessedTicket?.ticketNo ?? null,
    })),
    processTemplates: issueTemplates.map((template) => ({
      id: template.id,
      slug: template.slug,
      title: template.title,
      requiresApproval: template.requiresApproval,
      requestClassLabel: getRequestClassLabel(template.requestClass),
    })),
    units: units.map((unit) => ({
      id: unit.id,
      name: unit.name,
      members: unit.members.map((member) => ({
        id: member.id,
        fullName: member.fullName,
      })),
    })),
    existingTickets: existingTickets.map((ticket) => ({
      id: ticket.id,
      ticketNo: ticket.ticketNo,
      title: ticket.title,
      status: ticket.status,
      issueGroupName: ticket.issueGroup.name,
      targetUnitName: ticket.targetUnit?.name ?? null,
    })),
  };
}
