"use client";

import { startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Search, UserRound, Ticket } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useAppShell } from "@/components/app-shell";
import { cn } from "@/lib/utils";
import type { GlobalSearchResponse } from "@/lib/global-search";

const initialResults: GlobalSearchResponse = {
  users: [],
  tickets: [],
};

export function GlobalSearch() {
  const router = useRouter();
  const { requestNavigation } = useAppShell();
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GlobalSearchResponse>(initialResults);
  const deferredQuery = useDeferredValue(query);
  const trimmedQuery = deferredQuery.trim();
  const displayResults = trimmedQuery.length < 2 ? initialResults : results;

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  useEffect(() => {
    if (trimmedQuery.length < 2) {
      return;
    }

    const controller = new AbortController();

    const timeout = window.setTimeout(() => {
      startTransition(() => {
        setLoading(true);
        fetch(`/api/search/global?q=${encodeURIComponent(trimmedQuery)}`, {
          method: "GET",
          signal: controller.signal,
        })
          .then(async (response) => {
            if (!response.ok) {
              throw new Error("Search request failed");
            }

            return response.json() as Promise<GlobalSearchResponse>;
          })
          .then((data) => {
            setResults(data);
          })
          .catch((error) => {
            if ((error as Error).name !== "AbortError") {
              setResults(initialResults);
            }
          })
          .finally(() => {
            setLoading(false);
          });
      });
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [trimmedQuery]);

  const totalCount = useMemo(
    () => displayResults.users.length + displayResults.tickets.length,
    [displayResults]
  );

  return (
    <div ref={containerRef} className="relative isolate z-[var(--z-search-shell)] w-full min-w-0">
      <form
        className="relative"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = query.trim();
          if (!trimmed) return;
          requestNavigation({
            onConfirm: () => {
              setOpen(false);
              router.push(`/search?q=${encodeURIComponent(trimmed)}`);
            },
          });
        }}
      >
        <Input
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          placeholder="Kişi, talep başlığı, açıklama, departman..."
          className="pointer-events-auto w-full rounded-[var(--radius-lg)] border-border bg-[hsl(var(--surface-1))] pl-4 pr-16 shadow-[var(--shadow-sm)]"
          aria-label="Global arama"
        />
        {loading ? <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" /> : null}
        {!loading ? (
          <button
            type="submit"
            aria-label="Ara"
            className="group absolute right-2 top-1/2 flex h-9 min-w-9 -translate-y-1/2 items-center justify-start gap-0 overflow-hidden rounded-[var(--radius-md)] bg-foreground px-2.5 py-0 text-background transition-[max-width,opacity,padding] duration-[var(--motion-base)] ease-[var(--ease-standard)] hover:opacity-90 focus-visible:opacity-90"
          >
            <Search className="h-4 w-4 shrink-0" />
            <span className="max-w-0 overflow-hidden whitespace-nowrap pl-0 text-xs font-medium opacity-0 transition-[max-width,opacity,padding] duration-[var(--motion-base)] ease-[var(--ease-standard)] group-hover:max-w-16 group-hover:pl-2 group-hover:opacity-100 group-focus-visible:max-w-16 group-focus-visible:pl-2 group-focus-visible:opacity-100">
              Ara
            </span>
          </button>
        ) : null}
      </form>

      {open ? (
        <div className="absolute left-1/2 top-[calc(100%+0.5rem)] z-[var(--z-menu-backdrop)] w-[min(100vw-2rem,52rem)] -translate-x-1/2 overflow-hidden rounded-[var(--radius-xl)] border border-[hsl(var(--border-subtle))] bg-[hsl(var(--color-card))] shadow-[var(--shadow-lg)]">
          <div className="border-b border-border/70 bg-[hsl(var(--color-card))] px-4 py-3 text-xs text-muted-foreground">
            {query.trim().length < 2
              ? "Arama yapmak için en az 2 karakter giriniz. Sonuçlar erişim yetkilerinize göre listelenir."
              : loading
                ? "Aranıyor..."
                : totalCount > 0
                  ? `${totalCount} sonuç bulundu.`
                  : "Eşleşen kayıt bulunamadı."}
          </div>

          <div className="max-h-[28rem] overflow-y-auto bg-[hsl(var(--color-card))] p-2">
            {displayResults.users.length > 0 ? (
              <SearchSection title="Kişiler">
                {displayResults.users.map((user) => (
                  <SearchItem
                    key={user.id}
                    href={user.href}
                    icon={<UserRound className="h-4 w-4" />}
                    title={user.fullName}
                    subtitle={[user.roleLabel, user.unitName ?? "Departman yok", user.email].join(" • ")}
                    onSelect={() => {
                      requestNavigation({
                        onConfirm: () => {
                          setOpen(false);
                          router.push(user.href ?? "/search");
                        },
                      });
                      return false;
                    }}
                  />
                ))}
              </SearchSection>
            ) : null}

            {displayResults.tickets.length > 0 ? (
              <SearchSection title="Talepler">
                {displayResults.tickets.map((ticket) => (
                  <SearchItem
                    key={ticket.id}
                    href={ticket.href}
                    icon={<Ticket className="h-4 w-4" />}
                    title={ticket.title}
                    subtitle={[
                      ticket.requesterName,
                      ticket.targetUnitName ?? ticket.assigneeName ?? "Hedef belirtilmedi",
                      ticket.issueTemplateTitle ?? ticket.statusLabel,
                    ].join(" • ")}
                    meta={ticket.description?.trim() || ticket.ticketNo}
                    onSelect={() => {
                      requestNavigation({
                        onConfirm: () => {
                          setOpen(false);
                          router.push(ticket.href ?? "/search");
                        },
                      });
                      return false;
                    }}
                  />
                ))}
              </SearchSection>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SearchSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="px-1 py-1">
      <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{title}</div>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

function SearchItem({
  href,
  icon,
  title,
  subtitle,
  meta,
  onSelect,
}: {
  href: string | null;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  meta?: string;
  onSelect: () => boolean;
}) {
  const content = (
    <div className="flex items-start gap-3 rounded-[var(--radius-lg)] bg-[hsl(var(--color-card))] px-3 py-3 transition hover:bg-[hsl(var(--surface-hover))]">
      <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-border/70 bg-[hsl(var(--color-card))] text-muted-foreground">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-foreground">{title}</div>
        <div className="mt-1 truncate text-xs text-muted-foreground">{subtitle}</div>
        {meta ? <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">{meta}</div> : null}
      </div>
    </div>
  );

  if (!href) {
    return <div className={cn("cursor-default")}>{content}</div>;
  }

  return (
    <Link
      href={href}
      onClick={(event) => {
        if (!onSelect()) {
          event.preventDefault();
        }
      }}
      className="block"
    >
      {content}
    </Link>
  );
}
