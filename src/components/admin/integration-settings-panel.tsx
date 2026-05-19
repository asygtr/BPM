"use client";

import { useActionState } from "react";
import { ShieldCheck, TestTube2 } from "lucide-react";
import {
  saveArventoSettings,
  testArventoConnection,
  type AdminActionState,
} from "@/app/actions/admin";
import { ArventoSettingsView } from "@/lib/app-settings";

export function IntegrationSettingsPanel({
  arventoSettings,
}: {
  arventoSettings: ArventoSettingsView;
}) {
  const [saveState, saveAction] = useActionState<AdminActionState, FormData>(saveArventoSettings, {
    status: "idle",
  });
  const [testState, testAction] = useActionState<AdminActionState, FormData>(testArventoConnection, {
    status: "idle",
  });

  return (
    <div className="space-y-6">
      <section className="surface-1 rounded-[var(--radius-xl)] border p-6">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-foreground">Entegrasyonlar</h2>
          <p className="text-sm text-muted-foreground">
            Harici sistemlerle bağlantı ayarlarını bu alandan yönetin. Şu anda Arvento entegrasyonu desteklenmektedir.
          </p>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(340px,1fr)]">
        <form id="integration-settings-form" action={saveAction} className="surface-1 space-y-5 rounded-[var(--radius-xl)] border p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-foreground">Arvento entegrasyonu</h3>
              <p className="text-sm text-muted-foreground">Arvento rapor servisi için kimlik bilgilerini ve bağlantı adresini burada tanımlayın.</p>
            </div>
            <label className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-background px-3 py-2 text-sm font-medium text-foreground">
              <input type="checkbox" name="arventoEnabled" defaultChecked={arventoSettings.arventoEnabled} className="h-4 w-4" />
              Arvento entegrasyonu aktif
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Arvento API URL">
              <input
                type="text"
                name="arventoApiUrl"
                defaultValue={arventoSettings.arventoApiUrl}
                className="native-field"
                placeholder="https://ws.arvento.com/v1/report.asmx"
              />
            </Field>
            <Field label="Arvento kullanıcı adı">
              <input
                type="text"
                name="arventoUsername"
                defaultValue={arventoSettings.arventoUsername}
                className="native-field"
                placeholder="Arvento kullanıcı adı"
              />
            </Field>
            <Field label="PIN 1">
              <input
                type="password"
                name="arventoPin1"
                className="native-field"
                placeholder={arventoSettings.hasArventoPin1 ? "Kayıtlı PIN 1'i korumak için boş bırakın" : "Arvento PIN 1"}
              />
            </Field>
            <Field label="PIN 2">
              <input
                type="password"
                name="arventoPin2"
                className="native-field"
                placeholder={arventoSettings.hasArventoPin2 ? "Kayıtlı PIN 2'yi korumak için boş bırakın" : "Arvento PIN 2"}
              />
            </Field>
            <Field label="Dil">
              <input
                type="text"
                name="arventoLanguage"
                defaultValue={arventoSettings.arventoLanguage}
                className="native-field"
                placeholder="tr"
              />
            </Field>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-[var(--shadow-xs)] transition-[filter,transform] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:brightness-95 active:scale-[0.985]"
            >
              <ShieldCheck className="h-4 w-4" />
              Entegrasyon ayarlarını kaydet
            </button>
          </div>

          <ActionFeedback state={saveState} />
        </form>

        <div className="space-y-6">
          <section className="surface-1 rounded-[var(--radius-xl)] border p-6">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-foreground">Arvento bağlantısını test et</h3>
              <p className="text-sm text-muted-foreground">Girdiğiniz URL ve kimlik bilgileri ile Arvento servisine erişimi test edin.</p>
            </div>
            <div className="space-y-4">
              <button
                type="submit"
                form="integration-settings-form"
                formAction={testAction}
                className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-border/70 px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
              >
                <TestTube2 className="h-4 w-4" />
                Arvento bağlantısını test et
              </button>
              <ActionFeedback state={testState} />
            </div>
          </section>

          <section className="surface-1 rounded-[var(--radius-xl)] border p-6">
            <div className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">Entegrasyon notları</h3>
              <ul className="space-y-2 text-sm leading-6 text-muted-foreground">
                <li>Arvento ayarları yalnızca admin yetkisi olan kullanıcı tarafından değiştirilebilir.</li>
                <li>Arvento servisi SOAP tabanlıdır; bu nedenle bağlantı URL adresini doğru biçimde girin.</li>
                <li>Bu alan, gelecekte başka harici servis ayarları eklemek için genel bir entegrasyon merkezi sağlayacak.</li>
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
