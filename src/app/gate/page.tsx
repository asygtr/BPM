import { redirect } from "next/navigation";
import { TicketStatus } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canViewGateBoard } from "@/lib/permissions";
import { markLeaveGateExitFormAction } from "@/app/actions/tickets";
import { getLeaveDurationLabel, getLeaveGateStatusLabel, getLeaveTypeLabel } from "@/lib/leave";
import { PageShell } from "@/components/ui/page-shell";

export const dynamic = "force-dynamic";

export default async function GatePage() {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect("/api/auth/signin");
  }

  if (!canViewGateBoard(currentUser.unit?.name)) {
    redirect("/");
  }

  const today = new Date();
  const startOfDay = new Date(today);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(today);
  endOfDay.setHours(23, 59, 59, 999);

  const leaveTickets = await prisma.ticket.findMany({
    where: {
      issueTemplate: {
        is: {
          slug: "izin-talebi",
        },
      },
      status: {
        in: [TicketStatus.APPROVED, TicketStatus.IN_PROGRESS, TicketStatus.WAITING, TicketStatus.RESOLVED],
      },
      leaveRequest: {
        is: {
          startDate: { lte: endOfDay },
          endDate: { gte: startOfDay },
        },
      },
    },
    include: {
      requester: {
        select: {
          fullName: true,
          unit: {
            select: {
              name: true,
            },
          },
        },
      },
      leaveRequest: {
        include: {
          gateExitedBy: {
            select: {
              fullName: true,
            },
          },
        },
      },
    },
    orderBy: [
      { leaveRequest: { startDate: "asc" } },
      { requester: { fullName: "asc" } },
    ],
  });

  const pendingLeaves = leaveTickets.filter((ticket) => ticket.leaveRequest?.gateStatus === "PENDING");
  const exitedLeaves = leaveTickets.filter((ticket) => ticket.leaveRequest?.gateStatus === "EXITED");

  return (
    <PageShell>
      <section className="hero-panel p-5">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Nizamiye izin ekranı</h1>
        <p className="mt-2 text-sm text-muted-foreground">Bugün izni aktif olan personeller burada izlenir. Çıkış yapan personeli tek tuşla işaretleyebilirsiniz.</p>
      </section>

      <section className="space-y-4">
        <SectionTitle title="Çıkış bekleyenler" count={pendingLeaves.length} />
        <div className="grid gap-4 xl:grid-cols-2">
          {pendingLeaves.map((ticket) => {
            const leave = ticket.leaveRequest!;
            return (
              <article key={ticket.id} className="surface-1 rounded-[var(--radius-xl)] border p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-lg font-semibold text-foreground">{ticket.requester.fullName}</p>
                    <p className="text-sm text-muted-foreground">{ticket.requester.unit?.name ?? "Departman tanımsız"} • {ticket.ticketNo}</p>
                  </div>
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                    {getLeaveGateStatusLabel(leave.gateStatus)}
                  </span>
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <Info label="İzin türü" value={getLeaveTypeLabel(leave.leaveType)} />
                  <Info label="Süre" value={`${getLeaveDurationLabel(leave.duration)} • ${leave.totalDays.toString()} gün`} />
                  <Info label="Başlangıç" value={formatDate(leave.startDate)} />
                  <Info label="Bitiş" value={formatDate(leave.endDate)} />
                </div>
                <form action={markLeaveGateExitFormAction} className="mt-5 flex justify-end">
                  <input type="hidden" name="leaveRequestId" value={leave.id} />
                  <button type="submit" className="rounded-[var(--radius-md)] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:brightness-95">
                    Çıkış yaptı olarak işaretle
                  </button>
                </form>
              </article>
            );
          })}
          {pendingLeaves.length === 0 ? <EmptyCard text="Bugün çıkış bekleyen izinli personel yok." /> : null}
        </div>
      </section>

      <section className="space-y-4">
        <SectionTitle title="Çıkış yapılanlar" count={exitedLeaves.length} />
        <div className="grid gap-4 xl:grid-cols-2">
          {exitedLeaves.map((ticket) => {
            const leave = ticket.leaveRequest!;
            return (
              <article key={ticket.id} className="surface-1 rounded-[var(--radius-xl)] border p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-lg font-semibold text-foreground">{ticket.requester.fullName}</p>
                    <p className="text-sm text-muted-foreground">{ticket.requester.unit?.name ?? "Departman tanımsız"} • {ticket.ticketNo}</p>
                  </div>
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                    {getLeaveGateStatusLabel(leave.gateStatus)}
                  </span>
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <Info label="İzin türü" value={getLeaveTypeLabel(leave.leaveType)} />
                  <Info label="Süre" value={`${getLeaveDurationLabel(leave.duration)} • ${leave.totalDays.toString()} gün`} />
                  <Info label="Başlangıç" value={formatDate(leave.startDate)} />
                  <Info label="Çıkış kaydı" value={leave.gateExitedAt ? `${formatDateTime(leave.gateExitedAt)} • ${leave.gateExitedBy?.fullName ?? "-"}` : "-"} />
                </div>
              </article>
            );
          })}
          {exitedLeaves.length === 0 ? <EmptyCard text="Bugün çıkış kaydı yapılan personel yok." /> : null}
        </div>
      </section>
    </PageShell>
  );
}

function SectionTitle({ title, count }: { title: string; count: number }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <span className="rounded-full border border-border/70 bg-background px-3 py-1 text-xs text-muted-foreground">{count} kayıt</span>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card/75 px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className="mt-2 text-sm font-medium text-foreground">{value}</p>
    </div>
  );
}

function EmptyCard({ text }: { text: string }) {
  return <div className="surface-1 rounded-[var(--radius-xl)] border p-8 text-center text-sm text-muted-foreground">{text}</div>;
}

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(value);
}

function formatDateTime(value: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}
