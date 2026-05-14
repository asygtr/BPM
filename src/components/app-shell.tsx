"use client";

import * as React from "react";

const APP_SHELL_COLLAPSED_KEY = "iticket-app-shell-collapsed";

type AppShellContextValue = {
  collapsed: boolean;
  mobileOpen: boolean;
  toggleCollapsed: () => void;
  toggleMobile: () => void;
  closeMobile: () => void;
};

const AppShellContext = React.createContext<AppShellContextValue | null>(null);

export function AppShellProvider({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = React.useState(() => {
    if (typeof window === "undefined") {
      return false;
    }

    return window.localStorage.getItem(APP_SHELL_COLLAPSED_KEY) === "true";
  });
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    window.localStorage.setItem(APP_SHELL_COLLAPSED_KEY, String(collapsed));
  }, [collapsed]);

  const value = React.useMemo(
    () => ({
      collapsed,
      mobileOpen,
      toggleCollapsed: () => setCollapsed((current) => !current),
      toggleMobile: () => setMobileOpen((current) => !current),
      closeMobile: () => setMobileOpen(false),
    }),
    [collapsed, mobileOpen]
  );

  return <AppShellContext.Provider value={value}>{children}</AppShellContext.Provider>;
}

export function useAppShell() {
  const context = React.useContext(AppShellContext);

  if (!context) {
    throw new Error("useAppShell must be used within AppShellProvider");
  }

  return context;
}
