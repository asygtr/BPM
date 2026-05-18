import { PageShell } from "@/components/ui/page-shell";
import { Skeleton } from "@/components/ui/skeleton";

// Ortak sayfa başlığı iskeleti
function HeaderSkeleton({ withStats = false }: { withStats?: boolean }) {
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <Skeleton className="h-3 w-24 rounded-full" />
        <Skeleton className="h-10 w-64" />
      </div>
      {withStats ? (
        <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-[var(--radius-lg)] border border-border/60 bg-card/80 p-5 space-y-3">
              <Skeleton className="h-3 w-20 rounded-full" />
              <Skeleton className="h-9 w-16" />
              <Skeleton className="h-3 w-full rounded-full" />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// Kart + satır listesi iskeleti (Görevler, Açtığım kayıtlar)
function TicketListSkeleton() {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border/60 bg-card/80 overflow-hidden">
      <div className="p-6 space-y-3 border-b border-border/60">
        <Skeleton className="h-3 w-20 rounded-full" />
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-9 w-52 rounded-[var(--radius-md)]" />
      </div>
      <div className="divide-y divide-border/60">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="grid grid-cols-[140px_1fr_150px_120px] gap-3 px-4 py-3">
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-16 rounded-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-full max-w-xs" />
              <Skeleton className="h-3 w-40 rounded-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-4 w-24 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

// Dashboard KPI kartları iskeleti
function KpiGridSkeleton() {
  return (
    <div className="grid gap-4 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="rounded-[var(--radius-lg)] border border-border/60 bg-card/80 p-5 space-y-4">
          <div className="flex items-start justify-between">
            <div className="space-y-3 flex-1">
              <Skeleton className="h-3 w-20 rounded-full" />
              <Skeleton className="h-10 w-16" />
              <Skeleton className="h-3 w-32 rounded-full" />
            </div>
            <Skeleton className="h-6 w-12 rounded-full" />
          </div>
          <Skeleton className="h-14 w-full rounded-[var(--radius-sm)]" />
        </div>
      ))}
    </div>
  );
}

// Aksiyon paneli iskeleti
function ActionPanelSkeleton() {
  return (
    <div className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
      <div className="rounded-[var(--radius-lg)] border border-border/60 bg-card/80 p-6 space-y-4">
        <div className="space-y-2">
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-7 w-64" />
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-3xl border border-border/60 bg-background/70 p-4 space-y-3">
              <Skeleton className="h-3 w-24 rounded-full" />
              <Skeleton className="h-10 w-12" />
              <Skeleton className="h-4 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-[var(--radius-lg)] border border-border/60 bg-card/80 p-6 space-y-4">
        <div className="space-y-2">
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-7 w-48" />
        </div>
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="flex justify-between">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-8" />
              </div>
              <Skeleton className="h-3 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Form iskeleti (Yeni kayıt)
function FormSkeleton() {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border/60 bg-card/80 p-6">
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          <div className="space-y-3">
            <Skeleton className="h-3 w-16 rounded-full" />
            <Skeleton className="h-8 w-56" />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-[28px] border border-border/60 bg-background p-5 space-y-3">
                <Skeleton className="h-14 w-14 rounded-3xl" />
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-full rounded-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-[32px] border border-border/60 bg-card/80 p-5 space-y-4">
          <div className="space-y-2">
            <Skeleton className="h-3 w-20 rounded-full" />
            <Skeleton className="h-7 w-28" />
          </div>
          <Skeleton className="h-2 w-full rounded-full" />
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// Arama sayfası iskeleti
function SearchSkeleton() {
  return (
    <div className="space-y-5">
      <div className="rounded-[var(--radius-xl)] border border-border/60 bg-card/80 p-6 space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-72 rounded-full" />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="rounded-[var(--radius-lg)] border border-border/60 bg-card/80 p-6 space-y-4">
            <Skeleton className="h-6 w-24" />
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, j) => (
                <div key={j} className="rounded-2xl border border-border/60 bg-background/80 px-4 py-4 space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-full rounded-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Nizamiye sayfası iskeleti
function GateSkeleton() {
  return (
    <div className="space-y-6">
      <div className="rounded-[var(--radius-xl)] border border-border/60 bg-card/80 p-5 space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 rounded-full" />
      </div>
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={i} className="space-y-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            {Array.from({ length: 2 }).map((_, j) => (
              <div key={j} className="rounded-[var(--radius-xl)] border border-border/60 bg-card/80 p-5 space-y-4">
                <div className="flex justify-between">
                  <div className="space-y-2">
                    <Skeleton className="h-5 w-32" />
                    <Skeleton className="h-3 w-48 rounded-full" />
                  </div>
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {Array.from({ length: 4 }).map((_, k) => (
                    <div key={k} className="rounded-2xl border border-border/60 bg-background/80 px-4 py-3 space-y-2">
                      <Skeleton className="h-3 w-16 rounded-full" />
                      <Skeleton className="h-4 w-24" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// Admin sayfası iskeleti
function AdminSkeleton() {
  return (
    <div className="space-y-6">
      <div className="rounded-[var(--radius-xl)] border border-border/60 bg-card/80 p-5 space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-80 rounded-full" />
      </div>
      <div className="rounded-[var(--radius-xl)] border border-border/60 bg-card/80 p-2 flex flex-wrap gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-28 rounded-[var(--radius-md)]" />
        ))}
      </div>
      <div className="rounded-[var(--radius-xl)] border border-border/60 bg-card/80 p-5 space-y-2">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-72 rounded-full" />
      </div>
      <div className="rounded-[var(--radius-lg)] border border-border/60 bg-card/80 overflow-hidden">
        <div className="p-4 border-b border-border/60 flex gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-24 rounded-[var(--radius-md)]" />
          ))}
        </div>
        <div className="divide-y divide-border/60">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="grid grid-cols-[2fr_1fr_1fr_1fr_80px] gap-4 px-4 py-3">
              <Skeleton className="h-4 w-full max-w-[180px]" />
              <Skeleton className="h-4 w-20 rounded-full" />
              <Skeleton className="h-4 w-24 rounded-full" />
              <Skeleton className="h-4 w-16 rounded-full" />
              <Skeleton className="h-7 w-16 rounded-[var(--radius-sm)]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export type PageLoadingVariant =
  | "dashboard"
  | "ticket-list"
  | "form"
  | "search"
  | "gate"
  | "admin";

export function PageLoading({ variant = "ticket-list" }: { variant?: PageLoadingVariant }) {
  return (
    <PageShell>
      {variant === "dashboard" ? (
        <>
          <HeaderSkeleton withStats />
          <KpiGridSkeleton />
          <ActionPanelSkeleton />
        </>
      ) : variant === "ticket-list" ? (
        <>
          <HeaderSkeleton />
          <TicketListSkeleton />
        </>
      ) : variant === "form" ? (
        <>
          <HeaderSkeleton />
          <FormSkeleton />
        </>
      ) : variant === "search" ? (
        <SearchSkeleton />
      ) : variant === "gate" ? (
        <GateSkeleton />
      ) : variant === "admin" ? (
        <AdminSkeleton />
      ) : null}
    </PageShell>
  );
}
