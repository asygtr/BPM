"use client";

import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ReportPrintButton() {
  return (
    <Button type="button" variant="outline" className="gap-2" onClick={() => window.print()}>
      <FileText className="h-4 w-4" />
      PDF olarak dışa aktar
    </Button>
  );
}
