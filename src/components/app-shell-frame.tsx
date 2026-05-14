"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Sidebar } from "@/components/sidebar";
import { Header } from "@/components/header";
import { MotionWrapper } from "@/components/motion-wrapper";
import { useAppShell } from "@/components/app-shell";
import { cn } from "@/lib/utils";
import { UserRole } from "@prisma/client";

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
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      animate={
        prefersReducedMotion
          ? undefined
          : {
              ["--shell-sidebar-width" as string]: collapsed ? "5rem" : "17.75rem",
              ["--shell-header-left" as string]: collapsed ? "5rem" : "17.75rem",
              ["--shell-main-left" as string]: "0rem",
            }
      }
      transition={
        prefersReducedMotion
          ? undefined
          : {
              duration: 0.22,
              ease: [0.2, 0.8, 0.2, 1],
            }
      }
      className={cn(
        "premium-grid flex min-h-screen bg-background text-foreground",
        "[--shell-sidebar-width:17.75rem]",
        "[--shell-header-left:17.75rem]",
        "[--shell-main-left:0rem]"
      )}
    >
      <Sidebar currentUser={{ ...currentUser, unitName: currentUser.unit?.name ?? null }} hasAdminAccess={hasAdminAccess} />
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <Header currentUser={{ ...currentUser, unitName: currentUser.unit?.name ?? null }} notifications={notifications} />
        <main className="relative min-w-0 flex-1 pb-8 pt-18 pr-0" style={{ paddingLeft: "var(--shell-main-left)" }}>
          <MotionWrapper>{children}</MotionWrapper>
        </main>
      </div>
    </motion.div>
  );
}
