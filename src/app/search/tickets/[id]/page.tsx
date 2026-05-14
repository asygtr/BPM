import { notFound, redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/lib/auth";
import { getVisibleTicketById } from "@/lib/global-search";
import { defaultUiLabels } from "@/lib/ui-config";

export const dynamic = "force-dynamic";

export default async function SearchTicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect("/");
  }

  const { id } = await params;
  const ticket = await getVisibleTicketById(
    {
      id: currentUser.id,
      role: currentUser.role,
      unitId: currentUser.unitId ?? null,
      managedUnitId: currentUser.managedUnit?.id ?? null,
    },
    id
  );

  if (!ticket) {
    notFound();
  }

  const title = ticket.customIssueText?.trim() || ticket.title;

  return (
    <div className="space-y-6">
      <section className="hero-panel p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="border border-border bg-card text-foreground">{ticket.ticketNo}</Badge>
          <Badge className="border border-border bg-card text-foreground">{defaultUiLabels.ticketStatus[ticket.status]}</Badge>
          <Badge className="border border-border bg-card text-foreground">{defaultUiLabels.ticketPriority[ticket.priority]}</Badge>
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {[ticket.requester.fullName, ticket.targetUnit?.name ?? ticket.assignee?.fullName ?? "Hedef yok", ticket.issueTemplate?.title ?? ticket.issueGroup.name].join(" • ")}
        </p>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <InfoCard label="Talep sahibi" value={ticket.requester.fullName} />
        <InfoCard label="Atanan kişi" value={ticket.assignee?.fullName ?? "-"} />
        <InfoCard label="Hedef departman" value={ticket.targetUnit?.name ?? "-"} />
        <InfoCard label="Kategori" value={`${ticket.issueGroup.name} / ${ticket.issueTemplate?.title ?? "-"}`} />
        <InfoCard label="Oluşturulma" value={formatDate(ticket.createdAt)} />
        <InfoCard label="Son güncelleme" value={formatDate(ticket.updatedAt)} />
      </div>

      <div className="rounded-[var(--radius-xl)] border border-border/70 bg-card/95 p-5 shadow-[var(--shadow-sm)]">
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Talep detayı</div>
        <div className="mt-3 whitespace-pre-wrap text-sm leading-6 text-foreground">
          {ticket.description?.trim() || "Bu kayıt için açıklama girilmedi."}
        </div>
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

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  }).format(value);
}
