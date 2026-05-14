import { Prisma, TicketAssignmentMode, TicketPriority } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type IntakeFieldDefinition = {
  key: string;
  label?: string;
  type?: string;
  required?: boolean;
};

export async function allocateTicketNoFromTx(tx: Prisma.TransactionClient) {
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

export async function allocateTicketNo() {
  return prisma.$transaction(async (tx) => allocateTicketNoFromTx(tx));
}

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

export function extractIntakeData(formData: FormData, schema: Prisma.JsonValue | null | undefined) {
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

export function getAssignmentMode(params: {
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

export function getDefaultTicketPriority(value: FormDataEntryValue | null) {
  return (value || TicketPriority.MEDIUM) as TicketPriority;
}
