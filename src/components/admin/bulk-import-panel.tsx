"use client";

import { useActionState, useRef } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { importUsersFromExcel, type ImportActionState } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";

const plannedImports = [
  "Departmanlar",
  "Hizmet hedefleri",
  "İşlem adımları",
  "Kategoriler ve akışlar",
  "Onay hatları",
];

export function BulkImportPanel() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [state, action, pending] = useActionState<ImportActionState, FormData>(importUsersFromExcel, {
    status: "idle",
  });

  return (
    <div className="space-y-6">
      <section className="surface-1 rounded-[var(--radius-xl)] border p-5">
        <h2 className="text-lg font-semibold text-foreground">Toplu içe aktarma</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          Excel dosyasıyla yüksek adetli tanımları tek seferde sisteme alın. İlk aşamada personel içe aktarma aktif; diğer tanımlar aynı alana eklenecek.
        </p>
      </section>

      <section className="surface-1 rounded-[var(--radius-xl)] border p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" />
              <h3 className="text-base font-semibold text-foreground">Personel içe aktar</h3>
            </div>
            <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
              Şablonu indirip doldurun. Bu sürümde yalnızca Ad Soyad, E-posta, Geçici Şifre, Rol, Departman ve Aktif mi alanları kullanılır. Aynı e-posta varsa kullanıcı güncellenir, yoksa yeni kullanıcı oluşturulur.
            </p>
          </div>
          <a
            href="/api/admin/import/users-template"
            className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface-1))] px-4 text-sm font-medium text-foreground shadow-[var(--shadow-xs)] transition hover:bg-[hsl(var(--surface-hover))]"
          >
            <Download className="h-4 w-4" />
            Örnek Excel indir
          </a>
        </div>

        <form action={action} className="mt-5 space-y-4">
          <div className="rounded-[var(--radius-lg)] border border-dashed border-border/80 bg-background p-5">
            <input
              ref={fileInputRef}
              type="file"
              name="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="block w-full text-sm text-muted-foreground file:mr-4 file:rounded-[var(--radius-md)] file:border-0 file:bg-primary file:px-4 file:py-2 file:text-sm file:font-medium file:text-primary-foreground"
            />
            <p className="mt-3 text-xs text-muted-foreground">
              Yeni kullanıcı için geçici şifre zorunludur. Mevcut kullanıcıda şifre boş bırakılırsa eski şifre korunur.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>
              <Upload className="mr-2 h-4 w-4" />
              {pending ? "İçe aktarılıyor..." : "Dosyayı içe aktar"}
            </Button>
            {state.status === "success" ? <span className="text-sm text-green-600">{state.message}</span> : null}
            {state.status === "error" ? <span className="text-sm text-red-600">{state.message}</span> : null}
          </div>
        </form>

        {state.summary ? (
          <div className="mt-5 grid gap-3 md:grid-cols-4">
            <SummaryCard label="Toplam satır" value={state.summary.totalRows} />
            <SummaryCard label="Oluşturulan" value={state.summary.created} />
            <SummaryCard label="Güncellenen" value={state.summary.updated} />
            <SummaryCard label="Hata" value={state.summary.errors.length} />
          </div>
        ) : null}

        {state.summary?.errors.length ? (
          <div className="mt-5 rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-4">
            <h4 className="text-sm font-semibold text-red-800">Düzeltilmesi gereken satırlar</h4>
            <ul className="mt-3 max-h-72 space-y-2 overflow-auto text-sm text-red-700">
              {state.summary.errors.map((error, index) => (
                <li key={`${error}-${index}`}>{error}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="surface-1 rounded-[var(--radius-xl)] border p-5">
        <h3 className="text-base font-semibold text-foreground">Sıradaki içe aktarma başlıkları</h3>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {plannedImports.map((item) => (
            <div key={item} className="rounded-[var(--radius-lg)] border border-border/70 bg-background p-4">
              <div className="text-sm font-medium text-foreground">{item}</div>
              <div className="mt-1 text-xs text-muted-foreground">Şablon, doğrulama ve önizleme akışıyla eklenecek.</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border/70 bg-background p-4">
      <div className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className="mt-2 text-2xl font-semibold text-foreground">{value}</div>
    </div>
  );
}
