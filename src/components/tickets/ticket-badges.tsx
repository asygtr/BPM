"use client";

import { TicketPriority, TicketStatus } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { useUiConfig } from "@/components/ui-config-provider";

export function TicketPriorityBadge({ priority }: { priority: TicketPriority }) {
  const { labels } = useUiConfig();
  const colors: Record<TicketPriority, string> = {
    LOW: "border-emerald-700/10 bg-emerald-700/10 text-emerald-800 dark:text-emerald-200",
    MEDIUM: "border-amber-700/12 bg-amber-600/12 text-amber-800 dark:text-amber-200",
    HIGH: "border-orange-700/12 bg-orange-600/12 text-orange-800 dark:text-orange-200",
    URGENT: "border-rose-700/12 bg-rose-600/12 text-rose-800 dark:text-rose-200",
  };

  return <Badge className={colors[priority]}>{labels.ticketPriority[priority]}</Badge>;
}

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const { labels } = useUiConfig();
  const colors: Record<TicketStatus, string> = {
    NEW: "border-sky-700/10 bg-sky-600/10 text-sky-800 dark:text-sky-200",
    ON_APPROVAL: "border-amber-700/12 bg-amber-600/12 text-amber-800 dark:text-amber-200",
    APPROVED: "border-emerald-700/10 bg-emerald-700/10 text-emerald-800 dark:text-emerald-200",
    IN_PROGRESS: "border-indigo-700/10 bg-indigo-700/10 text-indigo-800 dark:text-indigo-200",
    WAITING: "border-[hsl(var(--border-strong))] bg-[hsl(var(--surface-3))] text-foreground/75",
    RESOLVED: "border-emerald-700/10 bg-emerald-700/10 text-emerald-800 dark:text-emerald-200",
    REJECTED: "border-rose-700/12 bg-rose-600/12 text-rose-800 dark:text-rose-200",
    CLOSED: "border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface-2))] text-foreground/70",
  };

  return <Badge className={colors[status]}>{labels.ticketStatus[status]}</Badge>;
}
