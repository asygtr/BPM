import { TicketPriority, TicketStatus } from "@prisma/client";
import { getGlobalAppSettings } from "@/lib/app-settings";
import { sendEmail } from "@/lib/email";
import { getUiConfigFromSettings } from "@/lib/ui-config";

type TicketAssignmentNotificationInput = {
  ticketNo: string;
  title: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignee?: {
    fullName: string;
    email: string;
  } | null;
  requester: {
    fullName: string;
    email: string;
  };
  targetUnitName?: string | null;
  requiresApproval: boolean;
};

type TicketActivityNotificationInput = {
  ticketNo: string;
  title: string;
  status: TicketStatus;
  actorName: string;
  summary: string;
  requester: {
    fullName: string;
    email: string;
  };
  assignee?: {
    fullName: string;
    email: string;
  } | null;
};

const defaultAssigneeSubject = "Size yeni talep atandı: {{ticketNo}}";
const defaultRequesterSubject = "Talebiniz kaydedildi: {{ticketNo}}";

const defaultAssigneeHtml = `
  <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937">
    <p>Merhaba {{recipientName}},</p>
    <p>Sistemde size yeni bir talep yönlendirildi.</p>
    <table style="border-collapse:collapse">
      <tr><td style="padding:4px 12px 4px 0"><strong>Kayıt No</strong></td><td>{{ticketNo}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Başlık</strong></td><td>{{title}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Öncelik</strong></td><td>{{priority}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Durum</strong></td><td>{{status}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Talebi açan</strong></td><td>{{requesterName}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Hedef departman</strong></td><td>{{targetUnitName}}</td></tr>
    </table>
  </div>
`;

const defaultRequesterHtml = `
  <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937">
    <p>Merhaba {{recipientName}},</p>
    <p>Talebiniz sisteme başarıyla kaydedildi.</p>
    <table style="border-collapse:collapse">
      <tr><td style="padding:4px 12px 4px 0"><strong>Kayıt No</strong></td><td>{{ticketNo}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Başlık</strong></td><td>{{title}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Öncelik</strong></td><td>{{priority}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Durum</strong></td><td>{{status}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Atanan kişi</strong></td><td>{{assigneeName}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Hedef departman</strong></td><td>{{targetUnitName}}</td></tr>
    </table>
  </div>
`;

const defaultActivityRequesterSubject = "Talebiniz güncellendi: {{ticketNo}}";
const defaultActivityAssigneeSubject = "Size atanan talepte güncelleme var: {{ticketNo}}";

const defaultActivityRequesterHtml = `
  <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937">
    <p>Merhaba {{recipientName}},</p>
    <p>Talebinizde yeni bir gelişme var.</p>
    <table style="border-collapse:collapse">
      <tr><td style="padding:4px 12px 4px 0"><strong>Kayıt No</strong></td><td>{{ticketNo}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Başlık</strong></td><td>{{title}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Durum</strong></td><td>{{status}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>İşlem yapan</strong></td><td>{{actorName}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Açıklama</strong></td><td>{{summary}}</td></tr>
    </table>
  </div>
`;

const defaultActivityAssigneeHtml = `
  <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937">
    <p>Merhaba {{recipientName}},</p>
    <p>Size atanan talepte yeni bir gelişme var.</p>
    <table style="border-collapse:collapse">
      <tr><td style="padding:4px 12px 4px 0"><strong>Kayıt No</strong></td><td>{{ticketNo}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Başlık</strong></td><td>{{title}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Durum</strong></td><td>{{status}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>İşlem yapan</strong></td><td>{{actorName}}</td></tr>
      <tr><td style="padding:4px 12px 4px 0"><strong>Açıklama</strong></td><td>{{summary}}</td></tr>
    </table>
  </div>
`;

function renderTemplate(template: string, variables: Record<string, string>) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => variables[key] ?? "");
}

function stripHtml(html: string) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\n\s+\n/g, "\n\n")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export async function sendTicketCreatedNotification(input: TicketAssignmentNotificationInput) {
  const settings = await getGlobalAppSettings();
  const uiConfig = getUiConfigFromSettings(settings);
  const variables = {
    appName: process.env.NEXT_PUBLIC_APP_NAME ?? "IT Ticket",
    ticketNo: input.ticketNo,
    title: input.title,
    priority: uiConfig.labels.ticketPriority[input.priority],
    status: uiConfig.labels.ticketStatus[input.status],
    requesterName: input.requester.fullName,
    assigneeName: input.assignee?.fullName ?? "Henüz atanmadı",
    targetUnitName: input.targetUnitName ?? "Genel akış",
  };

  if (input.assignee?.email) {
    const assigneeSubject = renderTemplate(
      settings?.assigneeSubjectTemplate || defaultAssigneeSubject,
      {
        ...variables,
        recipientName: input.assignee.fullName,
      }
    );
    const assigneeHtml = renderTemplate(
      settings?.assigneeHtmlTemplate || defaultAssigneeHtml,
      {
        ...variables,
        recipientName: input.assignee.fullName,
      }
    );

    await sendEmail({
      to: input.assignee.email,
      subject: assigneeSubject,
      text: stripHtml(assigneeHtml),
      html: assigneeHtml,
    });
  }

  if (
    input.requester.email &&
    (!input.assignee?.email || input.requester.email.toLowerCase() !== input.assignee.email.toLowerCase())
  ) {
    const requesterSubject = renderTemplate(
      settings?.requesterSubjectTemplate || defaultRequesterSubject,
      {
        ...variables,
        recipientName: input.requester.fullName,
      }
    );
    const requesterHtml = renderTemplate(
      settings?.requesterHtmlTemplate || defaultRequesterHtml,
      {
        ...variables,
        recipientName: input.requester.fullName,
      }
    );

    await sendEmail({
      to: input.requester.email,
      subject: requesterSubject,
      text: stripHtml(requesterHtml),
      html: requesterHtml,
    });
  }
}

export async function sendTicketActivityNotification(input: TicketActivityNotificationInput) {
  const settings = await getGlobalAppSettings();
  const uiConfig = getUiConfigFromSettings(settings);
  const variables = {
    appName: process.env.NEXT_PUBLIC_APP_NAME ?? "IT Ticket",
    ticketNo: input.ticketNo,
    title: input.title,
    status: uiConfig.labels.ticketStatus[input.status],
    actorName: input.actorName,
    summary: input.summary,
  };

  if (input.requester.email) {
    const requesterSubject = renderTemplate(settings?.activityRequesterSubjectTemplate || defaultActivityRequesterSubject, {
      ...variables,
      recipientName: input.requester.fullName,
    });
    const requesterHtml = renderTemplate(settings?.activityRequesterHtmlTemplate || defaultActivityRequesterHtml, {
      ...variables,
      recipientName: input.requester.fullName,
    });

    await sendEmail({
      to: input.requester.email,
      subject: requesterSubject,
      text: stripHtml(requesterHtml),
      html: requesterHtml,
    });
  }

  if (
    input.assignee?.email &&
    input.assignee.email.toLowerCase() !== input.requester.email.toLowerCase()
  ) {
    const assigneeSubject = renderTemplate(settings?.activityAssigneeSubjectTemplate || defaultActivityAssigneeSubject, {
      ...variables,
      recipientName: input.assignee.fullName,
    });
    const assigneeHtml = renderTemplate(settings?.activityAssigneeHtmlTemplate || defaultActivityAssigneeHtml, {
      ...variables,
      recipientName: input.assignee.fullName,
    });

    await sendEmail({
      to: input.assignee.email,
      subject: assigneeSubject,
      text: stripHtml(assigneeHtml),
      html: assigneeHtml,
    });
  }
}
