"use client";

import { CircleHelp } from "lucide-react";
import { HoverLabel } from "@/components/ui/hover-label";
import { cn } from "@/lib/utils";

export function HelpHint({
  label,
  side = "right",
  className,
}: {
  label: string;
  side?: "left" | "right";
  className?: string;
}) {
  return (
    <HoverLabel
      label={label}
      side={side}
      className={cn("align-middle", className)}
      labelClassName="w-64 max-w-[calc(100vw-2rem)]"
    >
      <button
        type="button"
        tabIndex={0}
        aria-label="Yardım bilgisini göster"
        className="focus-ring inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground transition hover:text-foreground"
      >
        <CircleHelp className="h-4 w-4" />
      </button>
    </HoverLabel>
  );
}
