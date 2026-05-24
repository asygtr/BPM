"use client";

import * as React from "react";
import { Sidebar } from "@/components/sidebar";
import { Header } from "@/components/header";
import { MotionWrapper } from "@/components/motion-wrapper";
import { useAppShell } from "@/components/app-shell";
import { cn } from "@/lib/utils";
import { UserRole } from "@prisma/client";
import { useNotificationStream } from "@/lib/use-notification-stream";

type HeaderNotification = {
  id: string;
  title: string;
  description: string;
  href: string;
};

export function AppShellFrame({
  children,
  currentUser,
  notifications,
  hasAdminAccess,
}: {
  children: React.ReactNode;
  currentUser: {
    fullName: string;
    role: UserRole;
    windowsUsername: string | null;
    unit?: {
      name: string;
    } | null;
  };
  notifications: HeaderNotification[];
  hasAdminAccess: boolean;
}) {
  const { collapsed } = useAppShell();
  const [liveNotifications, setLiveNotifications] = React.useState(notifications);

  React.useEffect(() => {
    setLiveNotifications(notifications);
  }, [notifications]);

  const refreshNotifications = React.useCallback(async () => {
    const response = await fetch("/api/notifications", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    });

    if (!response.ok) {
      return;
    }

    const payload = (await response.json()) as { notifications?: HeaderNotification[] };
    setLiveNotifications(payload.notifications ?? []);
  }, []);

  useNotificationStream(refreshNotifications);

  return (
    <div
      style={
        {
          ["--shell-sidebar-width" as string]: collapsed ? "5rem" : "17.75rem",
          ["--shell-header-left" as string]: collapsed ? "5rem" : "17.75rem",
          ["--shell-main-left" as string]: "0rem",
        }
      }
      className={cn(
        "premium-grid flex min-h-screen bg-background text-foreground transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)]",
        "[--shell-sidebar-width:17.75rem]",
        "[--shell-header-left:17.75rem]",
        "[--shell-main-left:0rem]"
      )}
    >
      <Sidebar currentUser={{ ...currentUser, unitName: currentUser.unit?.name ?? null }} notifications={liveNotifications} hasAdminAccess={hasAdminAccess} />
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <Header currentUser={{ ...currentUser, unitName: currentUser.unit?.name ?? null }} notifications={liveNotifications} />
        <main
          className="relative min-w-0 flex-1 overflow-x-hidden pb-8 pt-18 transition-[padding,width] duration-[var(--motion-base)] ease-[var(--ease-emphasized)]"
          style={{ paddingLeft: "var(--shell-main-left)" }}
        >
          <MotionWrapper>{children}</MotionWrapper>
        </main>
      </div>
    </div>
  );
}
