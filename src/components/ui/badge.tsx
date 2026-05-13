import * as React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "secondary" | "destructive" | "outline" | "success" | "warning";
}

function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
        {
          "border-[hsl(var(--color-primary)/0.12)] bg-primary text-primary-foreground hover:bg-primary/90": variant === "default",
          "border-[hsl(var(--border-subtle))] bg-secondary text-secondary-foreground hover:bg-secondary/85": variant === "secondary",
          "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/85": variant === "destructive",
          "border-[hsl(var(--border-subtle))] bg-transparent text-foreground": variant === "outline",
          "border-transparent bg-green-600 text-white hover:bg-green-700": variant === "success",
          "border-transparent bg-yellow-600 text-white hover:bg-yellow-700": variant === "warning",
        },
        className
      )}
      {...props}
    />
  );
}

export { Badge };
