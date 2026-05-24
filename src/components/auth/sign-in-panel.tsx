"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { signIn } from "next-auth/react";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type SignInPanelProps = {
  authError?: string | null;
};

function getAuthErrorMessage(error: string | null | undefined) {
  if (!error) return null;
  switch (error) {
    case "CredentialsSignin": return "Giriş başarısız. Bilgileriniz doğrulanamadı.";
    case "AccessDenied": return "Bu hesabın giriş izni yok.";
    default: return "Giriş sırasında bir hata oluştu. Lütfen tekrar deneyin.";
  }
}

export function SignInPanel({ authError }: SignInPanelProps) {
  const [adminUsername, setAdminUsername] = React.useState("admin");
  const [adminPassword, setAdminPassword] = React.useState("admin");
  const [adminError, setAdminError] = React.useState<string | null>(null);
  const [adminPending, setAdminPending] = React.useState(false);
  const pageLevelError = getAuthErrorMessage(authError);

  async function handleAdminSignIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdminPending(true);
    setAdminError(null);

    const result = await signIn("local-login", {
      username: adminUsername,
      password: adminPassword,
      callbackUrl: "/",
      redirect: false,
    });

    if (!result || result.error) {
      setAdminPending(false);
      setAdminError("Yönetici girişi başarısız. Bilgileri kontrol edin.");
      return;
    }

    window.location.href = result.url || "/";
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: [0.22, 0.72, 0, 1] }}
      className="mx-auto flex min-h-screen max-w-md items-center px-4 py-10"
    >
      <Card className="modern-surface w-full border border-border/70 bg-card/95 shadow-[var(--shadow-md)]">
        <CardContent className="space-y-6 p-6 md:p-7">
          {pageLevelError ? <p className="text-sm text-rose-600">{pageLevelError}</p> : null}
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-background/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" />
              Güvenli erişim
            </div>
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold tracking-[-0.03em] text-foreground">Giriş yap</h1>
              <p className="text-sm leading-6 text-muted-foreground">
                Talep, onay ve operasyon akışına tek merkezden devam edin.
              </p>
            </div>
          </div>

          <form onSubmit={handleAdminSignIn} className="space-y-4">
            <div className="grid gap-3">
              <label className="grid gap-1 text-sm font-medium text-slate-800">
                <span>Kullanıcı adı veya e-posta</span>
                <input
                  type="text"
                  value={adminUsername}
                  onChange={(event) => setAdminUsername(event.target.value)}
                  autoComplete="username"
                  className="h-11 w-full rounded-[var(--radius-md)] border border-slate-300 bg-white px-3 text-slate-950 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                />
              </label>
              <label className="grid gap-1 text-sm font-medium text-slate-800">
                <span>Şifre</span>
                <input
                  type="password"
                  value={adminPassword}
                  onChange={(event) => setAdminPassword(event.target.value)}
                  autoComplete="current-password"
                  className="h-11 w-full rounded-[var(--radius-md)] border border-slate-300 bg-white px-3 text-slate-950 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                />
              </label>
            </div>

            <Button
              type="submit"
              variant="success"
              className="h-11 w-full gap-2 !border-emerald-300 !bg-emerald-200 !text-emerald-950 hover:!bg-emerald-300"
              disabled={adminPending}
            >
              {adminPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Giriş yapılıyor...
                </>
              ) : "Giriş yap"}
            </Button>

            {adminError ? <p className="text-sm text-rose-700">{adminError}</p> : null}
          </form>
        </CardContent>
      </Card>
    </motion.div>
  );
}
