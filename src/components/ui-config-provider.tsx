"use client";

import * as React from "react";
import type { UiConfig } from "@/lib/ui-config";

const UiConfigContext = React.createContext<UiConfig | null>(null);

export function UiConfigProvider({
  value,
  children,
}: {
  value: UiConfig;
  children: React.ReactNode;
}) {
  return <UiConfigContext.Provider value={value}>{children}</UiConfigContext.Provider>;
}

export function useUiConfig() {
  const context = React.useContext(UiConfigContext);
  if (!context) {
    throw new Error("useUiConfig must be used within UiConfigProvider");
  }

  return context;
}
