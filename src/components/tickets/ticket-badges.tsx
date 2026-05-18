"use client";

import { TicketPriority, TicketStatus } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { useUiConfig } from "@/components/ui-config-provider";

export function TicketPriorityBadge({ priority }: { priority: TicketPriority }) {
  const { labels } = useUiConfig();
  const colors: Record<TicketPriority, string> = {
    LOW: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-700/30 dark:bg-emerald-700/20 dark:text-emerald-100",
    MEDIUM: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-700/30 dark:bg-amber-700/20 dark:text-amber-100",
    HIGH: "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-700/30 dark:bg-orange-700/20 dark:text-orange-100",
    URGENT: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-700/30 dark:bg-rose-700/20 dark:text-rose-100",
  };

  return <Badge className={colors[priority]}>{labels.ticketPriority[priority]}</Badge>;
}

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const { labels } = useUiConfig();
  const colors: Record<TicketStatus, string> = {
    NEW: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-700/30 dark:bg-sky-700/20 dark:text-sky-100",
    ON_APPROVAL: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-700/30 dark:bg-amber-700/20 dark:text-amber-100",
    APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-700/30 dark:bg-emerald-700/20 dark:text-emerald-100",
    IN_PROGRESS: "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-700/30 dark:bg-indigo-700/20 dark:text-indigo-100",
    WAITING: "border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-700/30 dark:bg-slate-700/20 dark:text-slate-100",
    RESOLVED: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-700/30 dark:bg-emerald-700/20 dark:text-emerald-100",
    REJECTED: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-700/30 dark:bg-rose-700/20 dark:text-rose-100",
    CLOSED: "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700/30 dark:bg-slate-800/40 dark:text-slate-100",
  };

  return <Badge className={colors[status]}>{labels.ticketStatus[status]}</Badge>;
}
