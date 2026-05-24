import type { CSSProperties } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SignInPanel } from "@/components/auth/sign-in-panel";

const fixedLightTheme = {
  colorScheme: "light",
  "--color-background": "0 0% 100%",
  "--color-foreground": "222 36% 8%",
  "--color-card": "0 0% 100%",
  "--color-card-foreground": "222 36% 8%",
  "--color-popover": "0 0% 100%",
  "--color-popover-foreground": "222 36% 8%",
  "--color-primary": "222 40% 12%",
  "--color-primary-foreground": "210 20% 98%",
  "--color-secondary": "210 18% 97%",
  "--color-secondary-foreground": "222 36% 8%",
  "--color-muted": "210 16% 96%",
  "--color-muted-foreground": "218 12% 36%",
  "--color-accent": "210 20% 94%",
  "--color-accent-foreground": "222 36% 8%",
  "--color-border": "214 16% 90%",
  "--color-input": "214 16% 90%",
  "--surface-0": "0 0% 100%",
  "--surface-1": "0 0% 100%",
  "--surface-2": "210 20% 98%",
  "--surface-3": "214 18% 94%",
  "--surface-hover": "210 18% 96%",
  "--surface-active": "214 20% 93%",
  "--surface-selected": "214 22% 92%",
  "--border-subtle": "214 16% 90%",
  "--border-strong": "215 14% 74%",
} as CSSProperties;

export const metadata = {
  title: "Giriş Yap - iticket",
  description: "Klasik iticket giriş ekranı.",
};

export default async function SignInPage() {
  const currentUser = await getCurrentUser();
  if (currentUser) {
    redirect("/");
  }

  return (
    <main
      className="min-h-screen bg-slate-100 text-slate-950"
      style={fixedLightTheme}
    >
      <SignInPanel />
    </main>
  );
}
