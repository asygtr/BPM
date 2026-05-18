"use client";

import * as React from "react";
import { signIn } from "next-auth/react";
import { Loader2 } from "lucide-react";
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
    <div className="mx-auto flex min-h-screen max-w-md items-center px-4 py-10">
      <Card className="w-full border-0 bg-card shadow-[var(--shadow-sm)]">
        <CardContent className="space-y-6 p-6 md:p-7">
          {pageLevelError ? <p className="text-sm text-rose-600">{pageLevelError}</p> : null}
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-foreground">Giriş yap</h1>
          </div>

          <form onSubmit={handleAdminSignIn} className="space-y-4">
            <div className="grid gap-3">
              <label className="grid gap-1 text-sm text-foreground">
                <span>Kullanıcı adı veya e-posta</span>
                <input
                  type="text"
                  value={adminUsername}
                  onChange={(event) => setAdminUsername(event.target.value)}
                  autoComplete="username"
                  className="native-field h-11 bg-background px-3"
                />
              </label>
              <label className="grid gap-1 text-sm text-foreground">
                <span>Şifre</span>
                <input
                  type="password"
                  value={adminPassword}
                  onChange={(event) => setAdminPassword(event.target.value)}
                  autoComplete="current-password"
                  className="native-field h-11 bg-background px-3"
                />
              </label>
            </div>

            <Button type="submit" className="h-11 w-full gap-2" disabled={adminPending}>
              {adminPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Giriş yapılıyor...
                </>
              ) : "Giriş yap"}
            </Button>

            {adminError ? <p className="text-sm text-rose-600">{adminError}</p> : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
