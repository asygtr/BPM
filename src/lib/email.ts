import nodemailer from "nodemailer";
import { EmailAuthMode } from "@prisma/client";
import { getGlobalAppSettings } from "@/lib/app-settings";

type EmailPayload = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

type ResolvedEmailSettings = {
  enabled: boolean;
  authMode: EmailAuthMode;
  mailFrom: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername: string;
  smtpPassword: string;
  oauthTenantId: string;
  oauthClientId: string;
  oauthClientSecret: string;
  oauthSenderEmail: string;
};

type CachedTransporter = {
  expiresAt: number;
  key: string;
  transporter: nodemailer.Transporter | null;
};

const EMAIL_TRANSPORT_CACHE_TTL_MS = 10 * 60 * 1000;

const globalEmailTransportCache = globalThis as typeof globalThis & {
  __iticketEmailTransportCache?: CachedTransporter;
};

function readNumber(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function isTruthy(value: string | undefined) {
  return value === "true" || value === "1";
}

function hasBasicSettings(settings: ResolvedEmailSettings) {
  return Boolean(
    settings.enabled &&
      settings.mailFrom &&
      settings.smtpHost &&
      settings.smtpPort &&
      settings.smtpUsername &&
      settings.smtpPassword
  );
}

function hasOauthSettings(settings: ResolvedEmailSettings) {
  return Boolean(
    settings.enabled &&
      settings.mailFrom &&
      settings.smtpHost &&
      settings.smtpPort &&
      settings.oauthTenantId &&
      settings.oauthClientId &&
      settings.oauthClientSecret &&
      settings.oauthSenderEmail
  );
}

function buildTransportCacheKey(settings: ResolvedEmailSettings) {
  return [
    settings.authMode,
    settings.mailFrom,
    settings.smtpHost,
    settings.smtpPort,
    settings.smtpSecure,
    settings.smtpUsername,
    settings.smtpPassword,
    settings.oauthTenantId,
    settings.oauthClientId,
    settings.oauthClientSecret,
    settings.oauthSenderEmail,
  ].join("|");
}

async function resolveEmailSettings(): Promise<ResolvedEmailSettings> {
  const stored = await getGlobalAppSettings();

  return {
    enabled: stored?.emailEnabled ?? false,
    authMode: stored?.emailAuthMode ?? EmailAuthMode.BASIC_SMTP,
    mailFrom: stored?.mailFrom ?? process.env.MAIL_FROM ?? "",
    smtpHost: stored?.smtpHost ?? process.env.SMTP_HOST ?? "",
    smtpPort: stored?.smtpPort ?? readNumber(process.env.SMTP_PORT, 587),
    smtpSecure: stored?.smtpSecure ?? isTruthy(process.env.SMTP_SECURE),
    smtpUsername: stored?.smtpUsername ?? process.env.SMTP_USER ?? "",
    smtpPassword: stored?.smtpPassword ?? process.env.SMTP_PASS ?? "",
    oauthTenantId: stored?.oauthTenantId ?? process.env.OFFICE365_TENANT_ID ?? "",
    oauthClientId: stored?.oauthClientId ?? process.env.OFFICE365_CLIENT_ID ?? "",
    oauthClientSecret: stored?.oauthClientSecret ?? process.env.OFFICE365_CLIENT_SECRET ?? "",
    oauthSenderEmail: stored?.oauthSenderEmail ?? process.env.OFFICE365_SENDER_EMAIL ?? "",
  };
}

async function getOffice365AccessToken(settings: ResolvedEmailSettings) {
  const response = await fetch(
    `https://login.microsoftonline.com/${settings.oauthTenantId}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: settings.oauthClientId,
        client_secret: settings.oauthClientSecret,
        scope: "https://outlook.office365.com/.default",
        grant_type: "client_credentials",
      }),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Office 365 token alinamadi: ${details}`);
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("Office 365 access token donmedi.");
  }

  return data.access_token;
}

async function getTransporter(settings: ResolvedEmailSettings) {
  const cacheKey = buildTransportCacheKey(settings);
  const cached = globalEmailTransportCache.__iticketEmailTransportCache;

  if (cached && cached.key === cacheKey && cached.expiresAt > Date.now()) {
    return cached.transporter;
  }

  let transporter: nodemailer.Transporter | null = null;

  if (settings.authMode === EmailAuthMode.OFFICE365_OAUTH2) {
    if (!hasOauthSettings(settings)) {
      return null;
    }

    const accessToken = await getOffice365AccessToken(settings);

    transporter = nodemailer.createTransport({
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      host: settings.smtpHost,
      port: settings.smtpPort,
      secure: settings.smtpSecure,
      auth: {
        type: "OAuth2",
        user: settings.oauthSenderEmail,
        accessToken,
      },
    });
  } else {
    if (!hasBasicSettings(settings)) {
      return null;
    }

    transporter = nodemailer.createTransport({
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      host: settings.smtpHost,
      port: settings.smtpPort,
      secure: settings.smtpSecure,
      auth: {
        user: settings.smtpUsername,
        pass: settings.smtpPassword,
      },
    });
  }

  globalEmailTransportCache.__iticketEmailTransportCache = {
    key: cacheKey,
    transporter,
    expiresAt: Date.now() + EMAIL_TRANSPORT_CACHE_TTL_MS,
  };

  return transporter;
}

export function getAppBaseUrl() {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    "http://localhost:2000"
  ).replace(/\/$/, "");
}

export async function sendEmail(payload: EmailPayload) {
  const settings = await resolveEmailSettings();
  const mailTransporter = await getTransporter(settings);

  if (!mailTransporter) {
    return { skipped: true as const };
  }

  await mailTransporter.sendMail({
    from: settings.mailFrom,
    to: payload.to,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
  });

  return { skipped: false as const };
}
