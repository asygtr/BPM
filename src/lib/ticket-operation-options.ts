export type TicketOperationOption = {
  value: string;
  label: string;
};

export function formatTicketOperationNote(
  operationLabel: string | null | undefined,
  note: string | null | undefined
) {
  const normalizedLabel = operationLabel?.trim() ?? "";
  const trimmedNote = note?.trim() ?? "";

  if (normalizedLabel && trimmedNote) {
    return `${normalizedLabel}: ${trimmedNote}`;
  }

  if (normalizedLabel) {
    return normalizedLabel;
  }

  return trimmedNote || null;
}
