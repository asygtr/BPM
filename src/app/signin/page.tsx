import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SignInPanel } from "@/components/auth/sign-in-panel";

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
    <main className="signin-shell min-h-screen bg-slate-50 text-slate-950">
      <SignInPanel />
    </main>
  );
}
