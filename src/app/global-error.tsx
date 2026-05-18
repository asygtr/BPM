"use client";

import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  console.error(error);

  return (
    <html lang="tr">
      <body className="bg-background text-foreground">
        <main className="mx-auto flex min-h-screen max-w-2xl items-center px-4 py-10">
          <div className="w-full rounded-[28px] border border-border/70 bg-card p-8 shadow-[var(--shadow-sm)]">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Uygulama hatası</p>
            <h1 className="mt-3 text-2xl font-semibold text-foreground">Beklenmeyen bir hata oluştu.</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Sayfayı yenileyin veya ana sayfaya dönerek işlemi tekrar başlatın.
            </p>
            <div className="mt-6 flex gap-2">
              <Button type="button" onClick={reset}>
                Yeniden yükle
              </Button>
              <Button type="button" variant="outline" onClick={() => window.location.assign("/")}>
                Ana sayfa
              </Button>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
