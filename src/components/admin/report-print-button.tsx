"use client";

import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ReportPrintButton() {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => window.print()}
      aria-label="Yazdır"
      className="group min-w-10 justify-start gap-0 overflow-hidden px-3"
    >
      <FileText className="h-4 w-4 shrink-0" />
      <span className="max-w-0 overflow-hidden whitespace-nowrap pl-0 opacity-0 transition-[max-width,opacity,padding] duration-[var(--motion-base)] ease-[var(--ease-standard)] group-hover:max-w-20 group-hover:pl-2 group-hover:opacity-100 group-focus-visible:max-w-20 group-focus-visible:pl-2 group-focus-visible:opacity-100">
        Yazdır
      </span>
    </Button>
  );
}
