"use client";

import { useActionState, useState } from "react";
import { EmailAuthMode } from "@prisma/client";
import { Mail, ShieldCheck, TestTube2 } from "lucide-react";
import {
  resetEmailSettingsAction,
  resetEmailTemplatesAction,
  saveEmailSettings,
  sendTestEmailAction,
  type AdminActionState,
} from "@/app/actions/admin";
import { useAppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";

type EmailSettingsView = {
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

const authModeLabels: Record<EmailAuthMode, string> = {
  BASIC_SMTP: "Office 365 / SMTP (E-posta + Şifre)",
  OFFICE365_OAUTH2: "Office 365 OAuth2 (Gelişmiş)",
};

export function AppSettingsPanel({
  emailSettings,
  users,
  units,
}: {
  emailSettings: EmailSettingsView;
  users: Array<{ id: string; fullName: string }>;
  units: Array<{ id: string; name: string }>;
}) {
  const [authMode, setAuthMode] = useState<EmailAuthMode>(emailSettings.emailAuthMode);
  const [saveState, saveAction] = useActionState<AdminActionState, FormData>(saveEmailSettings, { status: "idle" });
  const [testState, testAction] = useActionState<AdminActionState, FormData>(sendTestEmailAction, { status: "idle" });
  const [resetTemplatesState, resetTemplatesAction] = useActionState<AdminActionState, FormData>(resetEmailTemplatesAction, {
    status: "idle",
  });
  const [resetSettingsState, resetSettingsAction] = useActionState<AdminActionState, FormData>(resetEmailSettingsAction, {
    status: "idle",
  });
  const { requestConfirmation } = useAppShell();

  return (
    <div className="space-y-6">
      <section className="surface-1 rounded-[var(--radius-xl)] border p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/12 text-primary">
            <Mail className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-foreground">Uygulama ayarları</h2>
            <p className="text-sm text-muted-foreground">
              Oturum süresi, bildirim mailleri ve gönderim şablonlarını bu alandan yönetin.
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(340px,1fr)]">
        <form id="app-settings-form" action={saveAction} className="surface-1 space-y-5 rounded-[var(--radius-xl)] border p-6">
          <section className="space-y-4 rounded-[var(--radius-lg)] border border-border/70 bg-background/60 p-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground">Oturum ayarları</h3>
              <p className="text-sm text-muted-foreground">
                Kullanıcı oturumlarının toplam süresini ve etkin kullanımda ne sıklıkla yenileneceğini belirleyin.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Oturum süresi (dakika)">
                <input
                  type="number"
                  name="sessionMaxAgeMinutes"
                  min="5"
                  step="5"
                  defaultValue={String(emailSettings.sessionMaxAgeMinutes)}
                  className="native-field"
                />
              </Field>

              <Field label="Yenileme aralığı (dakika)">
                <input
                  type="number"
                  name="sessionUpdateAgeMinutes"
                  min="1"
                  step="1"
                  defaultValue={String(emailSettings.sessionUpdateAgeMinutes)}
                  className="native-field"
                />
              </Field>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-foreground">Mail gönderim ayarları</h3>
              <p className="text-sm text-muted-foreground">
                Sistem kayıt oluşturma ve güncelleme adımlarında mail gönderebilir.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-background px-3 py-2 text-sm font-medium text-foreground">
              <input type="checkbox" name="emailEnabled" defaultChecked={emailSettings.emailEnabled} className="h-4 w-4" />
              Mail bildirimleri aktif
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Yönetim onaycısı">
              <select name="directorApproverId" defaultValue={emailSettings.directorApproverId} className="native-select">
                <option value="">Seçili değil</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Varsayılan yedek sorumlu">
              <select name="fallbackAssigneeId" defaultValue={emailSettings.fallbackAssigneeId} className="native-select">
                <option value="">Seçili değil</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="İzin talebi İK birimi">
              <select name="hrUnitId" defaultValue={emailSettings.hrUnitId} className="native-select">
                <option value="">Seçili değil</option>
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Kimlik doğrulama tipi">
              <select
                name="emailAuthMode"
                defaultValue={emailSettings.emailAuthMode}
                className="native-select"
                onChange={(event) => setAuthMode(event.target.value as EmailAuthMode)}
              >
                {Object.values(EmailAuthMode).map((mode) => (
                  <option key={mode} value={mode}>
                    {authModeLabels[mode]}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Gönderen adresi">
              <input
                type="text"
                name="mailFrom"
                defaultValue={emailSettings.mailFrom}
                className="native-field"
                placeholder="IT Ticket <noreply@firma.com>"
              />
            </Field>

            <Field label="SMTP sunucusu">
              <input
                type="text"
                name="smtpHost"
                defaultValue={emailSettings.smtpHost || "smtp.office365.com"}
                className="native-field"
                placeholder="smtp.office365.com"
              />
            </Field>

            <Field label="SMTP portu">
              <input type="number" name="smtpPort" defaultValue={String(emailSettings.smtpPort || 587)} className="native-field" />
            </Field>

            <label className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-border/70 bg-background px-3 py-3 text-sm text-foreground">
              <input type="checkbox" name="smtpSecure" defaultChecked={emailSettings.smtpSecure} className="h-4 w-4" />
              TLS/SSL güvenli bağlantı
            </label>
          </div>

          {authMode === EmailAuthMode.BASIC_SMTP ? (
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Office 365 e-posta adresi">
                <input
                  type="text"
                  name="smtpUsername"
                  defaultValue={emailSettings.smtpUsername}
                  className="native-field"
                  placeholder="ornek@firma.com"
                />
              </Field>
              <Field label="Posta kutusu şifresi">
                <input
                  type="password"
                  name="smtpPassword"
                  className="native-field"
                  placeholder={emailSettings.hasSmtpPassword ? "Kayıtlı şifreyi korumak için boş bırakın" : "Office 365 şifresi"}
                />
              </Field>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Tenant ID">
                <input type="text" name="oauthTenantId" defaultValue={emailSettings.oauthTenantId} className="native-field" />
              </Field>
              <Field label="Client ID">
                <input type="text" name="oauthClientId" defaultValue={emailSettings.oauthClientId} className="native-field" />
              </Field>
              <Field label="Client secret">
                <input
                  type="password"
                  name="oauthClientSecret"
                  className="native-field"
                  placeholder={emailSettings.hasOauthClientSecret ? "Kayıtlı secret bilgisini korumak için boş bırakın" : "Office 365 client secret"}
                />
              </Field>
              <Field label="Gönderim yapacak posta kutusu">
                <input
                  type="email"
                  name="oauthSenderEmail"
                  defaultValue={emailSettings.oauthSenderEmail}
                  className="native-field"
                  placeholder="noreply@firma.com"
                />
              </Field>
            </div>
          )}

          <ActionFeedback state={saveState} />

          <section className="space-y-4 rounded-[var(--radius-lg)] border border-border/70 bg-background/60 p-4">
            <div className="space-y-1">
              <h4 className="text-sm font-semibold text-foreground">Mail şablonları</h4>
              <p className="text-sm text-muted-foreground">
                HTML içerik kullanabilirsiniz. Sistemde tanımlı alanlar: <code>{"{{ticketNo}}"}</code>, <code>{"{{title}}"}</code>, <code>{"{{priority}}"}</code>, <code>{"{{status}}"}</code>, <code>{"{{requesterName}}"}</code>, <code>{"{{assigneeName}}"}</code>, <code>{"{{targetUnitName}}"}</code>, <code>{"{{inboxUrl}}"}</code>, <code>{"{{recipientName}}"}</code>, <code>{"{{appName}}"}</code>.
              </p>
            </div>

            <div className="grid gap-4">
              <Field label="Atanan kişi mail konusu">
                <input
                  type="text"
                  name="assigneeSubjectTemplate"
                  defaultValue={emailSettings.assigneeSubjectTemplate}
                  className="native-field"
                  placeholder="Size yeni talep atandı: {{ticketNo}}"
                />
              </Field>
              <Field label="Atanan kişi HTML içeriği">
                <textarea
                  name="assigneeHtmlTemplate"
                  defaultValue={emailSettings.assigneeHtmlTemplate}
                  className="native-field min-h-52"
                  placeholder="<p>Merhaba {{recipientName}}, size yeni talep atandı...</p>"
                />
              </Field>
              <Field label="Talebi açan kişi mail konusu">
                <input
                  type="text"
                  name="requesterSubjectTemplate"
                  defaultValue={emailSettings.requesterSubjectTemplate}
                  className="native-field"
                  placeholder="Talebiniz kaydedildi: {{ticketNo}}"
                />
              </Field>
              <Field label="Talebi açan kişi HTML içeriği">
                <textarea
                  name="requesterHtmlTemplate"
                  defaultValue={emailSettings.requesterHtmlTemplate}
                  className="native-field min-h-52"
                  placeholder="<p>Merhaba {{recipientName}}, talebiniz sisteme kaydedildi.</p>"
                />
              </Field>
              <Field label="Hareket maili konusu - talep sahibi">
                <input
                  type="text"
                  name="activityRequesterSubjectTemplate"
                  defaultValue={emailSettings.activityRequesterSubjectTemplate}
                  className="native-field"
                  placeholder="Talebiniz güncellendi: {{ticketNo}}"
                />
              </Field>
              <Field label="Hareket maili HTML - talep sahibi">
                <textarea
                  name="activityRequesterHtmlTemplate"
                  defaultValue={emailSettings.activityRequesterHtmlTemplate}
                  className="native-field min-h-52"
                  placeholder="<p>Merhaba {{recipientName}}, talebinizde yeni bir gelişme var.</p>"
                />
              </Field>
              <Field label="Hareket maili konusu - atanan kişi">
                <input
                  type="text"
                  name="activityAssigneeSubjectTemplate"
                  defaultValue={emailSettings.activityAssigneeSubjectTemplate}
                  className="native-field"
                  placeholder="Size atanan talepte güncelleme var: {{ticketNo}}"
                />
              </Field>
              <Field label="Hareket maili HTML - atanan kişi">
                <textarea
                  name="activityAssigneeHtmlTemplate"
                  defaultValue={emailSettings.activityAssigneeHtmlTemplate}
                  className="native-field min-h-52"
                  placeholder="<p>Merhaba {{recipientName}}, size atanan talepte yeni bir gelişme var.</p>"
                />
              </Field>
            </div>
            <div className="flex flex-wrap gap-3">
              <form action={resetTemplatesAction}>
                <Button
                  type="submit"
                  variant="outline"
                  onClick={(event) => {
                    event.preventDefault();
                    requestConfirmation({
                      title: "Mail şablonları temizlensin mi?",
                      message: "Kaydedilmiş mail şablonları varsayılan boş duruma dönecek.",
                      confirmLabel: "Şablonları temizle",
                      variant: "destructive",
                      onConfirm: () => HTMLFormElement.prototype.submit.call(event.currentTarget.form!),
                    });
                  }}
                >
                  Şablonları temizle
                </Button>
              </form>
              <form action={resetSettingsAction}>
                <Button
                  type="submit"
                  variant="destructive"
                  onClick={(event) => {
                    event.preventDefault();
                    requestConfirmation({
                      title: "Mail ayarları sıfırlansın mı?",
                      message: "Mail gönderim ayarları kalıcı olarak temizlenecek.",
                      confirmLabel: "Ayarları sıfırla",
                      variant: "destructive",
                      onConfirm: () => HTMLFormElement.prototype.submit.call(event.currentTarget.form!),
                    });
                  }}
                >
                  Mail ayarlarını sıfırla
                </Button>
              </form>
            </div>
            <ActionFeedback state={resetTemplatesState} />
            <ActionFeedback state={resetSettingsState} />
          </section>

          <div className="flex justify-end">
            <Button type="submit">
              <ShieldCheck className="h-4 w-4" />
              Ayarları kaydet
            </Button>
          </div>
        </form>

        <div className="space-y-6">
          <section className="surface-1 space-y-4 rounded-[var(--radius-xl)] border p-6">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-foreground">Sistem tanımları</h3>
              <p className="text-sm text-muted-foreground">
                Sabit görünen talep grupları, iş alanları ve ortak etiketleri JSON olarak düzenleyebilirsiniz.
              </p>
            </div>
            <Field label="Talep grupları JSON">
              <textarea
                name="requestCategoriesJson"
                form="app-settings-form"
                defaultValue={emailSettings.requestCategoriesJson}
                className="native-field min-h-56 font-mono text-xs"
              />
            </Field>
            <Field label="İş alanları JSON">
              <textarea
                name="serviceAreasJson"
                form="app-settings-form"
                defaultValue={emailSettings.serviceAreasJson}
                className="native-field min-h-56 font-mono text-xs"
              />
            </Field>
            <Field label="Etiket sözlüğü JSON">
              <textarea
                name="uiLabelsJson"
                form="app-settings-form"
                defaultValue={emailSettings.uiLabelsJson}
                className="native-field min-h-56 font-mono text-xs"
              />
            </Field>
          </section>

          <section className="surface-1 space-y-4 rounded-[var(--radius-xl)] border p-6">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-foreground">Test gönderimi</h3>
              <p className="text-sm text-muted-foreground">
                Kayıtlı ayarlarla test maili gönderip bağlantıyı doğrulayın.
              </p>
            </div>
            <form action={testAction} className="space-y-4">
              <Field label="Test alıcı e-posta">
                <input type="email" name="testRecipient" className="native-field" placeholder="ornek@firma.com" />
              </Field>
              <Button type="submit" variant="outline">
                <TestTube2 className="h-4 w-4" />
                Test maili gönder
              </Button>
              <ActionFeedback state={testState} />
            </form>
          </section>

          <section className="surface-1 rounded-[var(--radius-xl)] border p-6">
            <div className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">Office 365 için gerekenler</h3>
              <ul className="space-y-2 text-sm leading-6 text-muted-foreground">
                <li>Pratik kurulum için ilk seçenek olarak <strong>Office 365 / SMTP (E-posta + Şifre)</strong> kullanın.</li>
                <li>Sunucu olarak <strong>smtp.office365.com</strong>, port olarak <strong>587</strong> girin.</li>
                <li><strong>outlook.office365.com</strong> genelde IMAP/POP istemcileri içindir; mail gönderimi için gerekli adres <strong>smtp.office365.com</strong> olur.</li>
                <li>Eğer e-posta ve şifre ile gönderim hata verirse, Microsoft 365 tarafında ilgili posta kutusunda <strong>Authenticated SMTP</strong> kapalı olabilir.</li>
              </ul>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm text-foreground">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

function ActionFeedback({ state }: { state: AdminActionState }) {
  if (state.status === "success") {
    return <p className="text-sm text-emerald-600">{state.message}</p>;
  }

  if (state.status === "error") {
    return <p className="text-sm text-rose-600">{state.message}</p>;
  }

  return null;
}
