"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, Radar, ShieldAlert } from "lucide-react";
import { MotionCard, MotionGroup, MotionItem } from "@/components/motion-system";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type DashboardKpi = {
  label: string;
  value: number;
  deltaLabel: string;
  tone: "sky" | "emerald" | "amber" | "rose";
  href: string;
  points: number[];
};

type DashboardAction = {
  label: string;
  value: number;
  description: string;
  href: string;
  tone: "sky" | "emerald" | "amber";
};

type DashboardRiskTicket = {
  id: string;
  ticketNo: string;
  title: string;
  dueLabel: string;
  tone: "kritik" | "uyari" | "normal";
  href: string;
};

type DashboardEvent = {
  id: string;
  ticketNo: string;
  ticketTitle: string;
  summary: string;
  createdAtLabel: string;
  href: string;
};

type DashboardWorkload = {
  label: string;
  value: number;
  colorClass: string;
};

export function WorkspaceOverview({
  title,
  kpis,
  actions,
  riskTickets,
  recentEvents,
  workload,
}: {
  title: string;
  kpis: DashboardKpi[];
  actions: DashboardAction[];
  riskTickets: DashboardRiskTicket[];
  recentEvents: DashboardEvent[];
  workload: DashboardWorkload[];
}) {
  return (
    <div className="grid gap-5">
      <MotionGroup className="grid gap-4 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.label} kpi={kpi} />
        ))}
      </MotionGroup>

      <div className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
        <MotionCard className="h-full">
        <Card className="modern-surface h-full border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Badge className="border border-border bg-background text-muted-foreground">Aksiyon panosu</Badge>
                <CardTitle className="mt-3 text-xl">{title}</CardTitle>
              </div>
              <Radar className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3">
            <MotionGroup className="grid gap-3 md:col-span-3 md:grid-cols-3">
            {actions.map((action) => (
              <MotionItem key={action.label}>
                <Link
                  href={action.href}
                  className="interactive-panel motion-card modern-surface rounded-3xl border border-border/70 bg-background/70 px-4 py-4 transition hover:border-primary/35 hover:bg-accent/50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{action.label}</p>
                      <AnimatedValue className="mt-3 text-4xl font-semibold tracking-[-0.04em] text-foreground" value={action.value} />
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">{action.description}</p>
                    </div>
                    <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl", getActionToneClass(action.tone))}>
                      {action.tone === "amber" ? <Clock3 className="h-5 w-5" /> : action.tone === "emerald" ? <CheckCircle2 className="h-5 w-5" /> : <ArrowRight className="h-5 w-5" />}
                    </div>
                  </div>
                </Link>
              </MotionItem>
            ))}
            </MotionGroup>
          </CardContent>
        </Card>
        </MotionCard>

        <MotionCard className="h-full" delay={0.04}>
        <Card className="modern-surface h-full border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Badge className="border border-border bg-background text-muted-foreground">Yük dağılımı</Badge>
                <CardTitle className="mt-3 text-xl">İş hacmi görünümü</CardTitle>
              </div>
              <ShieldAlert className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <WorkloadBars items={workload} />
          </CardContent>
        </Card>
        </MotionCard>
      </div>

      <div className="grid gap-5 xl:grid-cols-[0.92fr_1.08fr]">
        <MotionCard className="h-full">
        <Card className="modern-surface h-full border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Badge className="border border-border bg-background text-muted-foreground">Risk radarı</Badge>
                <CardTitle className="mt-3 text-xl">Bugün yakın takibe alınacak işler</CardTitle>
              </div>
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {riskTickets.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-sm text-muted-foreground">
                Bugün için kritik ya da uyarı seviyesinde iş görünmüyor.
              </div>
            ) : (
              <MotionGroup className="space-y-3">
                {riskTickets.map((ticket) => (
                  <MotionItem key={ticket.id}>
                    <Link
                      href={ticket.href}
                      className="interactive-panel motion-card modern-surface block rounded-2xl border border-border/70 bg-background/70 px-4 py-4 transition hover:border-primary/35 hover:bg-accent/50"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground">{ticket.title}</p>
                          <p className="mt-1 text-xs text-muted-foreground">{ticket.ticketNo}</p>
                        </div>
                        <Badge className={getRiskToneClass(ticket.tone)}>{ticket.dueLabel}</Badge>
                      </div>
                    </Link>
                  </MotionItem>
                ))}
              </MotionGroup>
            )}
          </CardContent>
        </Card>
        </MotionCard>

        <MotionCard className="h-full" delay={0.04}>
        <Card className="modern-surface h-full border-border/70 bg-card/95 shadow-[var(--shadow-sm)]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Badge className="border border-border bg-background text-muted-foreground">Canlı akış</Badge>
                <CardTitle className="mt-3 text-xl">Son süreç hareketleri</CardTitle>
              </div>
              <Clock3 className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {recentEvents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-sm text-muted-foreground">
                Son hareket bulunamadı.
              </div>
            ) : (
              <MotionGroup className="space-y-3">
                {recentEvents.map((event, index) => (
                  <MotionItem key={event.id}>
                    <Link
                      href={event.href}
                      className="interactive-panel motion-card modern-surface block rounded-2xl border border-border/70 bg-background/70 px-4 py-4 transition hover:border-primary/35 hover:bg-accent/50"
                    >
                      <div className="grid grid-cols-[auto_1fr] gap-3">
                        <div className="flex min-h-full flex-col items-center">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-border/70 bg-card text-foreground">
                            <span className="text-xs font-semibold">{index + 1}</span>
                          </div>
                          {index < recentEvents.length - 1 ? <div className="mt-2 h-full min-h-7 w-px bg-border/80" /> : null}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-foreground">{event.ticketNo} • {event.ticketTitle}</p>
                            <p className="text-xs text-muted-foreground">{event.createdAtLabel}</p>
                          </div>
                          <p className="mt-2 text-sm leading-6 text-muted-foreground">{event.summary}</p>
                        </div>
                      </div>
                    </Link>
                  </MotionItem>
                ))}
              </MotionGroup>
            )}
          </CardContent>
        </Card>
        </MotionCard>
      </div>
    </div>
  );
}

function AnimatedValue({ value, className }: { value: number; className?: string }) {
  const prefersReducedMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = React.useState(prefersReducedMotion ? value : 0);

  React.useEffect(() => {
    if (prefersReducedMotion) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDisplayValue(value);
      return;
    }

    const startedAt = performance.now();
    const duration = 900;

    function update(now: number) {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - (1 - progress) * (1 - progress);
      setDisplayValue(Math.round(value * eased));
      if (progress < 1) {
        window.requestAnimationFrame(update);
      }
    }

    const frame = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(frame);
  }, [prefersReducedMotion, value]);

  return <p className={className}>{displayValue}</p>;
}

function KpiCard({ kpi }: { kpi: DashboardKpi }) {
  return (
    <MotionCard className="h-full">
      <Link href={kpi.href} className="block h-full">
      <Card className="interactive-panel motion-card modern-surface h-full border-border/70 bg-card/95 shadow-[var(--shadow-sm)] transition hover:border-primary/35 hover:bg-card">
        <CardContent className="space-y-4 p-5 pt-6">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{kpi.label}</p>
              <AnimatedValue value={kpi.value} className="text-4xl font-semibold tracking-[-0.04em] text-foreground" />
              <p className="text-sm text-muted-foreground">{kpi.deltaLabel}</p>
            </div>
            <Badge className={getKpiToneClass(kpi.tone)}>7 gün</Badge>
          </div>
          <Sparkline points={kpi.points} tone={kpi.tone} label={`${kpi.label} son 7 gün grafiği`} />
        </CardContent>
      </Card>
      </Link>
    </MotionCard>
  );
}

function Sparkline({ points, tone, label }: { points: number[]; tone: DashboardKpi["tone"]; label: string }) {
  const prefersReducedMotion = useReducedMotion();
  const width = 220;
  const height = 56;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const range = Math.max(max - min, 1);
  const step = points.length > 1 ? width / (points.length - 1) : width;

  const path = points
    .map((point, index) => {
      const x = index * step;
      const y = height - ((point - min) / range) * (height - 8) - 4;
      return `${index === 0 ? "M" : "L"}${x},${y}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-14 w-full overflow-visible"
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      <motion.path
        d={path}
        fill="none"
        stroke={getToneStroke(tone)}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0.4 }}
        whileInView={prefersReducedMotion ? undefined : { pathLength: 1, opacity: 1 }}
        viewport={{ once: true, amount: 0.75 }}
        transition={prefersReducedMotion ? undefined : { duration: 0.8, ease: [0.22, 0.72, 0, 1] }}
      />
    </svg>
  );
}

function WorkloadBars({ items }: { items: DashboardWorkload[] }) {
  const prefersReducedMotion = useReducedMotion();
  const max = Math.max(...items.map((item) => item.value), 1);

  return (
    <div className="space-y-3">
      {items.map((item, index) => (
        <div key={item.label} className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-foreground">{item.label}</p>
            <p className="text-sm text-muted-foreground">{item.value}</p>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-background/90">
            <motion.div
              initial={prefersReducedMotion ? false : { width: 0, opacity: 0.75 }}
              whileInView={prefersReducedMotion ? undefined : { width: `${(item.value / max) * 100}%`, opacity: 1 }}
              viewport={{ once: true, amount: 0.9 }}
              transition={prefersReducedMotion ? undefined : { duration: 0.55, delay: index * 0.06, ease: [0.22, 0.72, 0, 1] }}
              className={cn("h-full rounded-full", item.colorClass)}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function getToneStroke(tone: DashboardKpi["tone"]) {
  if (tone === "emerald") return "#059669";
  if (tone === "amber") return "#d97706";
  if (tone === "rose") return "#e11d48";
  return "#0284c7";
}

function getKpiToneClass(tone: DashboardKpi["tone"]) {
  if (tone === "emerald") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (tone === "amber") return "border-amber-200 bg-amber-50 text-amber-700";
  if (tone === "rose") return "border-rose-200 bg-rose-50 text-rose-700";
  return "border-sky-200 bg-sky-50 text-sky-700";
}

function getActionToneClass(tone: DashboardAction["tone"]) {
  if (tone === "emerald") return "bg-emerald-100 text-emerald-700";
  if (tone === "amber") return "bg-amber-100 text-amber-700";
  return "bg-sky-100 text-sky-700";
}

function getRiskToneClass(tone: DashboardRiskTicket["tone"]) {
  if (tone === "kritik") return "border-rose-200 bg-rose-50 text-rose-700";
  if (tone === "uyari") return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-slate-200 bg-slate-100 text-slate-700";
}
