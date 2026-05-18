import { Prisma } from "@prisma/client";
import type { DocumentColumnSnapshot, DocumentFieldSnapshot } from "@/lib/document-templates";

export async function allocateManagedDocumentNoFromTx(tx: Prisma.TransactionClient) {
  await tx.ticketCounter.upsert({
    where: { key: "DOCUMENT" },
    update: {},
    create: {
      key: "DOCUMENT",
      value: 0,
    },
  });

  const counter = await tx.ticketCounter.update({
    where: { key: "DOCUMENT" },
    data: {
      value: {
        increment: 1,
      },
    },
    select: {
      value: true,
    },
  });

  return `DOC-${String(counter.value).padStart(4, "0")}`;
}

function parseJsonArray<T>(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !value.trim()) {
    return [];
  }

  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function parseDocumentRowsJson(value: FormDataEntryValue | null) {
  const parsed = parseJsonArray<Record<string, unknown>>(value);
  return parsed.map((entry) =>
    Object.fromEntries(
      Object.entries(entry).map(([key, cell]) => [key, typeof cell === "string" ? cell.trim() : ""]),
    ),
  );
}

export function parseDocumentFieldSchemaJson(value: FormDataEntryValue | null) {
  const parsed = parseJsonArray<DocumentFieldSnapshot>(value);
  return parsed.filter((entry) => typeof entry?.key === "string" && typeof entry?.label === "string");
}

export function parseDocumentTableSchemaJson(value: FormDataEntryValue | null) {
  const parsed = parseJsonArray<DocumentColumnSnapshot>(value);
  return parsed.filter((entry) => typeof entry?.key === "string" && typeof entry?.label === "string");
}

export function hasDocumentRowContent(rows: Array<Record<string, string>>) {
  return rows.some((row) => Object.values(row).some((value) => value.trim().length > 0));
}

export function parseJsonRecord(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, Prisma.JsonValue>;
}

export function readFieldValuesJson(value: Prisma.JsonValue | null | undefined) {
  const record = parseJsonRecord(value);
  if (!record) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(record).map(([key, entryValue]) => [key, typeof entryValue === "string" ? entryValue : ""]),
  );
}

export function readRowsJson(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((entry) => entry && typeof entry === "object" && !Array.isArray(entry))
    .map((entry) =>
      Object.fromEntries(
        Object.entries(entry as Record<string, Prisma.JsonValue>).map(([key, cell]) => [key, typeof cell === "string" ? cell : ""]),
      ),
    );
}

export function readFieldSchemaJson(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((entry) => entry && typeof entry === "object" && !Array.isArray(entry))
    .map((entry) => entry as unknown as DocumentFieldSnapshot)
    .filter((entry) => typeof entry.key === "string" && typeof entry.label === "string");
}

export function readTableSchemaJson(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((entry) => entry && typeof entry === "object" && !Array.isArray(entry))
    .map((entry) => entry as unknown as DocumentColumnSnapshot)
    .filter((entry) => typeof entry.key === "string" && typeof entry.label === "string");
}

