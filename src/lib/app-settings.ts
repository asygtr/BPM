import { EmailAuthMode } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { defaultRequestCategories, defaultServiceAreas, defaultUiLabels, getUiConfigFromSettings, toPrettyJson } from "@/lib/ui-config";

export const GLOBAL_APP_SETTINGS_KEY = "global";

export type EmailSettingsView = {
  directorApproverId: string;
  directorApproverName: string;
  fallbackAssigneeId: string;
  fallbackAssigneeName: string;
  hrUnitId: string;
  hrUnitName: string;
  emailEnabled: boolean;
  emailAuthMode: EmailAuthMode;
  mailFrom: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername: string;
  hasSmtpPassword: boolean;
  oauthTenantId: string;
  oauthClientId: string;
  hasOauthClientSecret: boolean;
  oauthSenderEmail: string;
  assigneeSubjectTemplate: string;
  assigneeHtmlTemplate: string;
  requesterSubjectTemplate: string;
  requesterHtmlTemplate: string;
  activityRequesterSubjectTemplate: string;
  activityRequesterHtmlTemplate: string;
  activityAssigneeSubjectTemplate: string;
  activityAssigneeHtmlTemplate: string;
  sessionMaxAgeMinutes: number;
  sessionUpdateAgeMinutes: number;
  requestCategoriesJson: string;
  serviceAreasJson: string;
  uiLabelsJson: string;
};

function parseSessionMinutes(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(parsed, min), max);
}

export const DEFAULT_SESSION_MAX_AGE_MINUTES = parseSessionMinutes(
  process.env.NEXTAUTH_SESSION_MAX_AGE_MINUTES,
  480,
  5,
  7 * 24 * 60
);
export const DEFAULT_SESSION_UPDATE_AGE_MINUTES = parseSessionMinutes(
  process.env.NEXTAUTH_SESSION_UPDATE_AGE_MINUTES,
  30,
  1,
  DEFAULT_SESSION_MAX_AGE_MINUTES
);

const globalAppSettingsSelect = {
  key: true,
  directorApproverId: true,
  fallbackAssigneeId: true,
  hrUnitId: true,
  emailEnabled: true,
  emailAuthMode: true,
  mailFrom: true,
  smtpHost: true,
  smtpPort: true,
  smtpSecure: true,
  smtpUsername: true,
  smtpPassword: true,
  oauthTenantId: true,
  oauthClientId: true,
  oauthClientSecret: true,
  oauthSenderEmail: true,
  assigneeSubjectTemplate: true,
  assigneeHtmlTemplate: true,
  requesterSubjectTemplate: true,
  requesterHtmlTemplate: true,
  activityRequesterSubjectTemplate: true,
  activityRequesterHtmlTemplate: true,
  activityAssigneeSubjectTemplate: true,
  activityAssigneeHtmlTemplate: true,
  sessionMaxAgeMinutes: true,
  sessionUpdateAgeMinutes: true,
  requestCategoriesJson: true,
  serviceAreasJson: true,
  uiLabelsJson: true,
  arventoEnabled: true,
  arventoApiUrl: true,
  arventoUsername: true,
  arventoPin1: true,
  arventoPin2: true,
  arventoLanguage: true,
  directorApprover: {
    select: {
      id: true,
      fullName: true,
    },
  },
  fallbackAssignee: {
    select: {
      id: true,
      fullName: true,
    },
  },
  hrUnit: {
    select: {
      id: true,
      name: true,
    },
  },
} as const;

const legacyGlobalAppSettingsSelect = {
  key: true,
  directorApproverId: true,
  fallbackAssigneeId: true,
  hrUnitId: true,
  emailEnabled: true,
  emailAuthMode: true,
  mailFrom: true,
  smtpHost: true,
  smtpPort: true,
  smtpSecure: true,
  smtpUsername: true,
  smtpPassword: true,
  oauthTenantId: true,
  oauthClientId: true,
  oauthClientSecret: true,
  oauthSenderEmail: true,
  assigneeSubjectTemplate: true,
  assigneeHtmlTemplate: true,
  requesterSubjectTemplate: true,
  requesterHtmlTemplate: true,
  activityRequesterSubjectTemplate: true,
  activityRequesterHtmlTemplate: true,
  activityAssigneeSubjectTemplate: true,
  activityAssigneeHtmlTemplate: true,
  requestCategoriesJson: true,
  serviceAreasJson: true,
  uiLabelsJson: true,
  arventoEnabled: true,
  arventoApiUrl: true,
  arventoUsername: true,
  arventoPin1: true,
  arventoPin2: true,
  arventoLanguage: true,
  directorApprover: {
    select: {
      id: true,
      fullName: true,
    },
  },
  fallbackAssignee: {
    select: {
      id: true,
      fullName: true,
    },
  },
  hrUnit: {
    select: {
      id: true,
      name: true,
    },
  },
} as const;

function isSessionSettingsColumnError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("sessionMaxAgeMinutes") ||
    message.includes("sessionUpdateAgeMinutes") ||
    message.includes("session_max_age_minutes") ||
    message.includes("session_update_age_minutes")
  );
}

async function loadGlobalAppSettings() {
  try {
    return await prisma.appSettings.findUnique({
      where: { key: GLOBAL_APP_SETTINGS_KEY },
      select: globalAppSettingsSelect,
    });
  } catch (error) {
    if (!isSessionSettingsColumnError(error)) {
      throw error;
    }

    const legacySettings = await prisma.appSettings.findUnique({
      where: { key: GLOBAL_APP_SETTINGS_KEY },
      select: legacyGlobalAppSettingsSelect,
    });

    return legacySettings
      ? {
          ...legacySettings,
          sessionMaxAgeMinutes: null,
          sessionUpdateAgeMinutes: null,
        }
      : null;
  }
}

const getCachedGlobalAppSettings = unstable_cache(loadGlobalAppSettings, ["global-app-settings"], {
  revalidate: 30,
});

export async function getGlobalAppSettings() {
  return getCachedGlobalAppSettings();
}

export async function getGlobalAppSettingsUncached() {
  return loadGlobalAppSettings();
}

export async function getEmailSettingsView(): Promise<EmailSettingsView> {
  const settings = await getGlobalAppSettings();

  return {
    directorApproverId: settings?.directorApproverId ?? "",
    directorApproverName: settings?.directorApprover?.fullName ?? "",
    fallbackAssigneeId: settings?.fallbackAssigneeId ?? "",
    fallbackAssigneeName: settings?.fallbackAssignee?.fullName ?? "",
    hrUnitId: settings?.hrUnitId ?? "",
    hrUnitName: settings?.hrUnit?.name ?? "",
    emailEnabled: settings?.emailEnabled ?? false,
    emailAuthMode: settings?.emailAuthMode ?? EmailAuthMode.BASIC_SMTP,
    mailFrom: settings?.mailFrom ?? "",
    smtpHost: settings?.smtpHost ?? process.env.SMTP_HOST ?? "",
    smtpPort: settings?.smtpPort ?? Number.parseInt(process.env.SMTP_PORT ?? "587", 10),
    smtpSecure: settings?.smtpSecure ?? (process.env.SMTP_SECURE === "true" || process.env.SMTP_SECURE === "1"),
    smtpUsername: settings?.smtpUsername ?? process.env.SMTP_USER ?? "",
    hasSmtpPassword: Boolean(settings?.smtpPassword ?? process.env.SMTP_PASS),
    oauthTenantId: settings?.oauthTenantId ?? process.env.OFFICE365_TENANT_ID ?? "",
    oauthClientId: settings?.oauthClientId ?? process.env.OFFICE365_CLIENT_ID ?? "",
    hasOauthClientSecret: Boolean(settings?.oauthClientSecret ?? process.env.OFFICE365_CLIENT_SECRET),
    oauthSenderEmail: settings?.oauthSenderEmail ?? process.env.OFFICE365_SENDER_EMAIL ?? "",
    assigneeSubjectTemplate: settings?.assigneeSubjectTemplate ?? "",
    assigneeHtmlTemplate: settings?.assigneeHtmlTemplate ?? "",
    requesterSubjectTemplate: settings?.requesterSubjectTemplate ?? "",
    requesterHtmlTemplate: settings?.requesterHtmlTemplate ?? "",
    activityRequesterSubjectTemplate: settings?.activityRequesterSubjectTemplate ?? "",
    activityRequesterHtmlTemplate: settings?.activityRequesterHtmlTemplate ?? "",
    activityAssigneeSubjectTemplate: settings?.activityAssigneeSubjectTemplate ?? "",
    activityAssigneeHtmlTemplate: settings?.activityAssigneeHtmlTemplate ?? "",
    sessionMaxAgeMinutes: settings?.sessionMaxAgeMinutes ?? DEFAULT_SESSION_MAX_AGE_MINUTES,
    sessionUpdateAgeMinutes: settings?.sessionUpdateAgeMinutes ?? DEFAULT_SESSION_UPDATE_AGE_MINUTES,
    requestCategoriesJson: settings?.requestCategoriesJson ?? toPrettyJson(defaultRequestCategories),
    serviceAreasJson: settings?.serviceAreasJson ?? toPrettyJson(defaultServiceAreas),
    uiLabelsJson: settings?.uiLabelsJson ?? toPrettyJson(defaultUiLabels),
  };
}

export async function getUiConfigView() {
  const settings = await getGlobalAppSettings();
  return getUiConfigFromSettings(settings);
}

export type ArventoSettingsView = {
  arventoEnabled: boolean;
  arventoApiUrl: string;
  arventoUsername: string;
  hasArventoPin1: boolean;
  hasArventoPin2: boolean;
  arventoLanguage: string;
};

export async function getArventoSettingsView(): Promise<ArventoSettingsView> {
  const settings = await getGlobalAppSettings();

  return {
    arventoEnabled: settings?.arventoEnabled ?? false,
    arventoApiUrl: settings?.arventoApiUrl ?? "https://ws.arvento.com/v1/report.asmx",
    arventoUsername: settings?.arventoUsername ?? "",
    hasArventoPin1: Boolean(settings?.arventoPin1 ?? ""),
    hasArventoPin2: Boolean(settings?.arventoPin2 ?? ""),
    arventoLanguage: settings?.arventoLanguage ?? "tr",
  };
}

export async function getSessionSettings() {
  const settings = await getGlobalAppSettingsUncached();

  return {
    sessionMaxAgeMinutes: settings?.sessionMaxAgeMinutes ?? DEFAULT_SESSION_MAX_AGE_MINUTES,
    sessionUpdateAgeMinutes: settings?.sessionUpdateAgeMinutes ?? DEFAULT_SESSION_UPDATE_AGE_MINUTES,
  };
}
