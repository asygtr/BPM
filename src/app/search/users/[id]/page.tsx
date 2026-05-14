import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getVisibleUserById } from "@/lib/global-search";
import { defaultUiLabels } from "@/lib/ui-config";

export const dynamic = "force-dynamic";

export default async function SearchUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect("/");
  }

  const { id } = await params;
  const user = await getVisibleUserById(
    {
      id: currentUser.id,
      role: currentUser.role,
      unitId: currentUser.unitId ?? null,
      managedUnitId: currentUser.managedUnit?.id ?? null,
    },
    id
  );

  if (!user) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <section className="hero-panel p-6">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">{user.fullName}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {[defaultUiLabels.userRole[user.role], user.unit?.name ?? "Departman yok", user.email].join(" • ")}
        </p>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <InfoCard label="Durum" value={user.isActive ? "Aktif" : "Pasif"} />
        <InfoCard label="Üst yönetici" value={user.supervisor?.fullName ?? "-"} />
        <InfoCard label="Yönettiği birim" value={user.managedUnit?.name ?? "-"} />
        <InfoCard label="Kayıt oluşturulma" value={new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }).format(user.createdAt)} />
        <InfoCard label="Açtığı kayıt" value={String(user._count.requestedTickets)} />
        <InfoCard label="Atanmış kayıt" value={String(user._count.assignedTickets)} />
        <InfoCard label="Hedef kayıt" value={String(user._count.targetTickets)} />
        <InfoCard label="Açık görev/adım" value={`${user._count.tasks} görev • ${user._count.processSteps} adım`} />
      </div>
    </div>
  );
}

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius-xl)] border border-border/70 bg-card/95 p-5 shadow-[var(--shadow-sm)]">
      <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className="mt-2 text-base text-foreground">{value}</div>
    </div>
  );
}
