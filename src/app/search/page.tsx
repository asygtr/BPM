import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth";
import { searchGlobal } from "@/lib/global-search";
import { PageShell } from "@/components/ui/page-shell";

export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    redirect("/");
  }

  const params = (await searchParams) ?? {};
  const query = Array.isArray(params.q) ? params.q[0] ?? "" : params.q ?? "";
  const results = query.trim()
    ? await searchGlobal(
        {
          id: currentUser.id,
          role: currentUser.role,
          unitId: currentUser.unitId ?? null,
          managedUnitId: currentUser.managedUnit?.id ?? null,
        },
        query
      )
    : { users: [], tickets: [] };

  return (
    <PageShell>
      <section className="hero-panel p-6">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Arama sonuçları</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          <strong className="text-foreground">{query || "-"}</strong> için rolünüze uygun kayıtlar listeleniyor.
        </p>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
          <CardHeader>
            <CardTitle>Kişiler</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {results.users.length > 0 ? results.users.map((user) => {
              const content = (
                <>
                  <div className="text-sm font-semibold text-foreground">{user.fullName}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{[user.roleLabel, user.unitName ?? "Departman yok", user.email].join(" • ")}</div>
                </>
              );

              return user.href ? (
                <Link key={user.id} href={user.href} className="block rounded-2xl border border-border/70 bg-background/80 px-4 py-4 transition hover:bg-muted/50">
                  {content}
                </Link>
              ) : (
                <div key={user.id} className="rounded-2xl border border-border/70 bg-background/80 px-4 py-4">
                  {content}
                </div>
              );
            }) : <div className="text-sm text-muted-foreground">Eşleşen kişi bulunamadı.</div>}
          </CardContent>
        </Card>

        <Card className="border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
          <CardHeader>
            <CardTitle>Talepler</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {results.tickets.length > 0 ? results.tickets.map((ticket) => (
              <Link key={ticket.id} href={ticket.href} className="block rounded-2xl border border-border/70 bg-background/80 px-4 py-4 transition hover:bg-muted/50">
                <div className="text-sm font-semibold text-foreground">{ticket.title}</div>
                <div className="mt-1 text-xs text-muted-foreground">{[ticket.requesterName, ticket.targetUnitName ?? ticket.assigneeName ?? "Hedef yok", ticket.statusLabel].join(" • ")}</div>
                <div className="mt-2 text-xs text-muted-foreground">{ticket.description?.trim() || ticket.ticketNo}</div>
              </Link>
            )) : <div className="text-sm text-muted-foreground">Eşleşen talep bulunamadı.</div>}
          </CardContent>
        </Card>
      </div>
    </PageShell>
  );
}
