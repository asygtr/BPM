"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-2xl items-center px-4 py-10">
      <div className="w-full rounded-[28px] border border-border/70 bg-card p-8 shadow-[var(--shadow-sm)]">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Bir sorun oluştu</p>
        <h1 className="mt-3 text-2xl font-semibold text-foreground">Sayfa şu anda yüklenemiyor.</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          İşleminiz yarıda kaldıysa yeniden deneyin. Sorun devam ederse sistem yöneticinize bilgi verin.
        </p>
        <div className="mt-6 flex gap-2">
          <Button type="button" onClick={reset}>
            Tekrar dene
          </Button>
          <Button type="button" variant="outline" onClick={() => window.location.assign("/")}>
            Ana sayfaya dön
          </Button>
        </div>
      </div>
    </main>
  );
}
