"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HelpHint } from "@/components/ui/help-hint";
import { MotionCard, MotionGroup, MotionItem } from "@/components/motion-system";
import { cn } from "@/lib/utils";

type PageShellProps = {
  children: React.ReactNode;
  className?: string;
  size?: "default" | "wide" | "form";
};

type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description?: string;
  helpText?: string;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
  stats?: Array<{
    label: string;
    value: string | number;
  }>;
};

export function PageShell({ children, className, size = "wide" }: PageShellProps) {
  const sizeClass =
    size === "form"
      ? "max-w-[980px]"
      : size === "default"
      ? "max-w-[1280px]"
      : "max-w-[1600px]";

  return (
    <div
      className={cn(
        "flex w-full min-w-0 flex-col gap-6 py-6 pr-2 md:py-8 xl:pr-4",
        sizeClass,
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  helpText,
  backHref,
  backLabel = "Geri",
  actions,
  stats,
}: PageHeaderProps) {
  return (
    <section className="page-header-shell">
      {backHref ? (
        <div className="page-back-row">
          <Button asChild variant="ghost" className="page-back-button">
            <Link href={backHref} aria-label={backLabel}>
              <ArrowLeft className="h-4 w-4" />
              <span>{backLabel}</span>
            </Link>
          </Button>
        </div>
      ) : null}

      <div className="page-header-topbar">
        <MotionItem className="min-w-0 flex-1 space-y-2">
          {eyebrow ? <p className="page-eyebrow">{eyebrow}</p> : null}
          <div className="flex items-center gap-3">
            <h1 className="page-title">{title}</h1>
            {helpText ? <HelpHint label={helpText} side="right" /> : null}
          </div>
          {description ? <p className="page-description">{description}</p> : null}
        </MotionItem>
        {actions ? <MotionItem className="flex items-center gap-3">{actions}</MotionItem> : null}
      </div>

      {stats?.length ? (
        <MotionGroup className="grid gap-4 md:grid-cols-3 xl:grid-cols-4">
          {stats.map((stat) => (
            <MetricCard key={stat.label} label={stat.label} value={stat.value} />
          ))}
        </MotionGroup>
      ) : null}
    </section>
  );
}

export function SectionCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <Card className={cn("section-card", className)}>{children}</Card>;
}

export function MetricCard({
  label,
  value,
  className,
}: {
  label: string;
  value: string | number;
  className?: string;
}) {
  return (
    <MotionCard className="h-full">
      <Card className={cn("metric-card modern-surface h-full", className)}>
        <p className="metric-label">{label}</p>
        <p className="metric-value">{value}</p>
      </Card>
    </MotionCard>
  );
}
