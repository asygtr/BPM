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
  requestCategoriesJson: string;
  serviceAreasJson: string;
  uiLabelsJson: string;
};

const getCachedGlobalAppSettings = unstable_cache(
  async () =>
    prisma.appSettings.findUnique({
      where: { key: GLOBAL_APP_SETTINGS_KEY },
      include: {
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
      },
    }),
  ["global-app-settings"],
  { revalidate: 30 }
);

export async function getGlobalAppSettings() {
  return getCachedGlobalAppSettings();
}

export async function getGlobalAppSettingsUncached() {
  return prisma.appSettings.findUnique({
    where: { key: GLOBAL_APP_SETTINGS_KEY },
    include: {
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
    },
  });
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
