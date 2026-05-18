"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function HoverLabel({
  label,
  children,
  side = "left",
  className,
  labelClassName,
}: {
  label: string;
  children: ReactNode;
  side?: "left" | "right";
  className?: string;
  labelClassName?: string;
}) {
  return (
    <div className={cn("group/hover-label relative inline-flex items-center", className)}>
      {children}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1/2 z-20 hidden w-64 max-w-[calc(100vw-2rem)] -translate-y-1/2 items-start rounded-[var(--radius-md)] border border-border/70 bg-card/95 px-3 py-2 text-left text-xs font-medium leading-5 text-foreground opacity-0 shadow-[var(--shadow-sm)] backdrop-blur-sm transition-[opacity,transform] duration-[var(--motion-base)] ease-[var(--ease-standard)] md:inline-flex group-focus-within/hover-label:opacity-100 group-hover/hover-label:opacity-100 whitespace-normal break-normal [overflow-wrap:normal] [word-break:normal]",
          side === "left"
            ? "right-[calc(100%+0.5rem)] translate-x-1 group-focus-within/hover-label:translate-x-0 group-hover/hover-label:translate-x-0"
            : "left-[calc(100%+0.5rem)] -translate-x-1 group-focus-within/hover-label:translate-x-0 group-hover/hover-label:translate-x-0",
          labelClassName
        )}
      >
        {label}
      </span>
    </div>
  );
}
