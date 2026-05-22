"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const APP_SHELL_COLLAPSED_KEY = "iticket-app-shell-collapsed";

type AppShellContextValue = {
  collapsed: boolean;
  mobileOpen: boolean;
  toggleCollapsed: () => void;
  toggleMobile: () => void;
  closeMobile: () => void;
  requestNavigation: (options?: { onConfirm?: () => void }) => boolean;
  requestConfirmation: (options: ConfirmationRequest) => void;
  setNavigationGuard: (guard: NavigationGuard | null) => void;
};

type NavigationGuard = {
  message: string;
};

type ConfirmationRequest = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "destructive";
  onConfirm?: () => void;
};

const AppShellContext = React.createContext<AppShellContextValue | null>(null);

export function AppShellProvider({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [navigationGuard, setNavigationGuard] = React.useState<NavigationGuard | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = React.useState<ConfirmationRequest | null>(null);

  React.useEffect(() => {
    const storedCollapsed = window.localStorage.getItem(APP_SHELL_COLLAPSED_KEY);
    if (storedCollapsed === "true" || storedCollapsed === "false") {
      setCollapsed(storedCollapsed === "true");
    }
  }, []);

  React.useEffect(() => {
    window.localStorage.setItem(APP_SHELL_COLLAPSED_KEY, String(collapsed));
  }, [collapsed]);

  React.useEffect(() => {
    if (!navigationGuard) {
      return;
    }

    const guardMessage = navigationGuard.message;

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = guardMessage;
      return guardMessage;
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [navigationGuard]);

  const requestNavigation = React.useCallback(({ onConfirm }: { onConfirm?: () => void } = {}) => {
    if (!navigationGuard) {
      onConfirm?.();
      return true;
    }

    setPendingConfirmation({
      title: "Sayfadan ayrılmak istiyor musunuz?",
      message: navigationGuard.message,
      confirmLabel: "Ayrıl",
      cancelLabel: "Kal",
      variant: "default",
      onConfirm,
    });
    return false;
  }, [navigationGuard]);

  const requestConfirmation = React.useCallback((options: ConfirmationRequest) => {
    setPendingConfirmation({
      confirmLabel: "Onayla",
      cancelLabel: "Vazgeç",
      variant: "default",
      ...options,
    });
  }, []);

  const handleConfirmNavigation = React.useCallback(() => {
    const nextAction = pendingConfirmation?.onConfirm;
    setPendingConfirmation(null);
    nextAction?.();
  }, [pendingConfirmation]);

  const value = React.useMemo(
    () => ({
      collapsed,
      mobileOpen,
      toggleCollapsed: () => setCollapsed((current) => !current),
      toggleMobile: () => setMobileOpen((current) => !current),
      closeMobile: () => setMobileOpen(false),
      requestNavigation,
      requestConfirmation,
      setNavigationGuard,
    }),
    [collapsed, mobileOpen, requestConfirmation, requestNavigation]
  );

  return (
    <AppShellContext.Provider value={value}>
      {children}
      <Dialog open={Boolean(pendingConfirmation)} onOpenChange={(open) => !open && setPendingConfirmation(null)}>
        <DialogContent className="w-[min(32rem,calc(100vw-2rem))] rounded-[24px] p-0">
          <div className="space-y-5 p-6">
            <DialogHeader>
              <DialogTitle>{pendingConfirmation?.title}</DialogTitle>
              <DialogDescription>{pendingConfirmation?.message}</DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setPendingConfirmation(null)}>
                {pendingConfirmation?.cancelLabel ?? "Vazgeç"}
              </Button>
              <Button
                type="button"
                variant={pendingConfirmation?.variant === "destructive" ? "destructive" : "default"}
                onClick={handleConfirmNavigation}
              >
                {pendingConfirmation?.confirmLabel ?? "Onayla"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AppShellContext.Provider>
  );
}

export function useAppShell() {
  const context = React.useContext(AppShellContext);

  if (!context) {
    throw new Error("useAppShell must be used within AppShellProvider");
  }

  return context;
}
