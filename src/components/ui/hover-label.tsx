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
          "pointer-events-none absolute top-1/2 z-20 hidden -translate-y-1/2 items-center whitespace-nowrap rounded-full border border-border/70 bg-card/95 px-3 py-1.5 text-xs font-medium text-foreground opacity-0 shadow-[var(--shadow-sm)] backdrop-blur-sm transition-[opacity,transform] duration-[var(--motion-base)] ease-[var(--ease-standard)] md:inline-flex group-focus-within/hover-label:opacity-100 group-hover/hover-label:opacity-100",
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
