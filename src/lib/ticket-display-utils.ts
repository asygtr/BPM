import { Prisma } from "@prisma/client";
import { APP_LOCALE, BOOLEAN_DISPLAY, DATE_FORMAT_OPTIONS } from "@/lib/app-constants";

/**
 * Formats intake schema entries for display purposes.
 * Converts JsonValue objects into readable key-value pairs.
 */
export function formatIntakeEntries(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return [];
  }

  return Object.entries(value as Record<string, Prisma.JsonValue>).map(([key, entryValue]) => ({
    key,
    label: humanizeToken(key),
    value: formatIntakeValue(entryValue),
  }));
}

/**
 * Converts snake_case or kebab-case strings to Title Case.
 * Example: "custom_field_name" → "Custom Field Name"
 */
export function humanizeToken(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (letter) => letter.toLocaleUpperCase("tr-TR"));
}

/**
 * Formats individual intake values for readable display.
 * Handles booleans, dates, arrays, and objects.
 */
function formatIntakeValue(value: Prisma.JsonValue | null | undefined): string {
  if (value === null || value === undefined) {
    return "-";
  }

  if (typeof value === "boolean") {
    return value ? BOOLEAN_DISPLAY.TRUE : BOOLEAN_DISPLAY.FALSE;
  }

  if (typeof value === "number") {
    return String(value);
  }

  if (typeof value === "string") {
    // Check if it's a date string
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
      try {
        const date = new Date(value);
        return date.toLocaleDateString(APP_LOCALE);
      } catch {
        return value;
      }
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((v) => formatIntakeValue(v)).join(", ");
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}
