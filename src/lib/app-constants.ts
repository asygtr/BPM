/**
 * Centralized application constants for consistency across the app
 */

// ===== Locale Configuration =====
export const APP_LOCALE = "tr-TR";

// ===== Boolean Display Values (Turkish) =====
export const BOOLEAN_DISPLAY = {
  TRUE: "Evet",
  FALSE: "Hayır",
  YES_VALUES: ["evet", "e", "true", "1", "aktif", "active"],
} as const;

// ===== Ticket Event Types =====
export const TICKET_EVENT_TYPES = {
  CREATED: "TICKET_CREATED",
  APPROVED: "TICKET_APPROVED",
  REJECTED: "TICKET_REJECTED",
  STATUS_CHANGED: "TICKET_STATUS_CHANGED",
  REOPENED: "TICKET_REOPENED",
  OWNERSHIP_CHANGED: "TICKET_OWNERSHIP_CHANGED",
  NOTE_ADDED: "TICKET_NOTE_ADDED",
  NOTE_UPDATED: "TICKET_NOTE_UPDATED",
  NOTE_DELETED: "TICKET_NOTE_DELETED",
} as const;

// ===== Leave Event Types =====
export const LEAVE_EVENT_TYPES = {
  GATE_EXIT_MARKED: "LEAVE_GATE_EXIT_MARKED",
} as const;

// ===== Requester Visible Timeline Events =====
export const REQUESTER_VISIBLE_EVENT_TYPES = new Set([
  TICKET_EVENT_TYPES.CREATED,
  TICKET_EVENT_TYPES.APPROVED,
  TICKET_EVENT_TYPES.REJECTED,
  TICKET_EVENT_TYPES.STATUS_CHANGED,
  TICKET_EVENT_TYPES.REOPENED,
  LEAVE_EVENT_TYPES.GATE_EXIT_MARKED,
]);

// ===== Date Formatting Options =====
export const DATE_FORMAT_OPTIONS = {
  SHORT_DATE: {
    day: "2-digit" as const,
    month: "2-digit" as const,
    year: "numeric" as const,
  },
  RELATIVE_TIME: {
    year: "numeric" as const,
    month: "long" as const,
    day: "numeric" as const,
    hour: "2-digit" as const,
    minute: "2-digit" as const,
  },
  TIME_ONLY: {
    hour: "2-digit" as const,
    minute: "2-digit" as const,
  },
  FULL_DATE_TIME: {
    day: "numeric" as const,
    month: "long" as const,
    year: "numeric" as const,
    hour: "2-digit" as const,
    minute: "2-digit" as const,
  },
} as const;

// ===== Tailwind Grid Layout Classes =====
export const GRID_LAYOUTS = {
  // Form layouts
  FORM_TWO_COLUMN: "grid gap-5 lg:h-[calc(100vh-8.75rem)] lg:grid-cols-[minmax(0,1.2fr)_320px] xl:grid-cols-[minmax(0,1.35fr)_360px]",
  FORM_SIDEBAR_WIDTH_LG: "320px",
  FORM_SIDEBAR_WIDTH_XL: "360px",

  // Header layout
  HEADER_GRID: "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(32rem,40rem)_minmax(0,1fr)] lg:gap-6",

  // Dashboard layouts
  DASHBOARD_CARDS_3COL: "grid gap-4 xl:grid-cols-4",
  DASHBOARD_CARDS_2COL: "grid gap-5 xl:grid-cols-[1.05fr_0.95fr]",
  DASHBOARD_OVERVIEW_MD3: "grid gap-3 md:grid-cols-3",
  DASHBOARD_SECTION_2COL: "grid gap-5 xl:grid-cols-[0.92fr_1.08fr]",
  PAGE_2COL: "grid gap-6 xl:grid-cols-2",
  PAGE_CUSTOM_2COL: "grid gap-6 xl:grid-cols-[0.78fr_1.22fr]",

  // Gate layouts
  GATE_2COL: "grid gap-4 xl:grid-cols-2",
  GATE_MD2COL: "grid gap-3 md:grid-cols-2",

  // Admin table layouts
  WORKFLOW_TABLE_FORM: "grid gap-4 lg:grid-cols-[1.2fr_1.4fr_140px_auto]",
  WORKFLOW_TABLE_ROW: "grid gap-3 lg:grid-cols-[1.1fr_1.4fr_120px_auto]",
  WORKFLOW_TABLE_DETAIL: "grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_120px_auto] lg:items-center",
  WORKFLOW_TABLE_4COL: "grid gap-4 lg:grid-cols-4",
  WORKFLOW_TABLE_2COL: "grid gap-4 lg:grid-cols-2",

  // Generic multi-column layouts
  TEXT_3COL: "grid gap-4 text-sm text-muted-foreground md:grid-cols-3",
  LIST_AUTO_2COL: "grid grid-cols-[auto_1fr] gap-3",
} as const;

// ===== Z-Index Values =====
export const Z_INDEX = {
  HEADER: 80,
  MODAL: 100,
  DROPDOWN: 90,
} as const;

// ===== Animation/Transition Values =====
export const ANIMATION = {
  MOTION_BASE: "var(--motion-base)",
  EASE_EMPHASIZED: "var(--ease-emphasized)",
  DURATION_BASE: "duration-[var(--motion-base)]",
} as const;

// ===== File Upload Configuration =====
export const FILE_UPLOAD = {
  MAX_PDF_SIZE: 10 * 1024 * 1024, // 10MB
  MAX_EXCEL_SIZE: 5 * 1024 * 1024, // 5MB
  ALLOWED_PDF_EXTENSION: ".pdf",
  ALLOWED_EXCEL_EXTENSION: ".xlsx",
} as const;

// ===== Numeric Constants =====
export const APP_NUMBERS = {
  HEADER_HEIGHT: "4rem", // h-16 = 64px = 4rem
  HEADER_HEIGHT_REM: 4,
  SIDEBAR_ITEM_MIN_WIDTH: 200,
} as const;

// ===== Timeout/Cooldown Values =====
export const TIMEOUTS = {
  DEBOUNCE_MS: 300,
  API_TIMEOUT_MS: 30000,
  POLL_INTERVAL_MS: 5000,
} as const;
