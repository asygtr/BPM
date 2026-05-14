"use client";

import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import {
  ChevronLeft,
  LayoutDashboard,
  LineChart,
  Ticket,
  ClipboardList,
  ListChecks,
  Shield,
  DoorOpen,
  X,
  ArrowUpRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { HoverLabel } from "@/components/ui/hover-label";
import { useAppShell } from "@/components/app-shell";
import { usePathname } from "next/navigation";
import { UserRole } from "@prisma/client";
import { getAppReleaseLabel } from "@/lib/app-release";
import { canCreateRequest, canViewGateBoard, canViewIncomingTickets, canViewOutgoingTickets, canViewReports } from "@/lib/permissions";

type MenuItem = {
  icon: typeof LayoutDashboard;
  label: string;
  href: string;
  badge?: number;
};

export function Sidebar({
  currentUser,
  hasAdminAccess,
}: {
  currentUser: {
    fullName: string;
    role: UserRole;
    unitName?: string | null;
  };
  hasAdminAccess: boolean;
}) {
  const pathname = usePathname();
  const releaseLabel = getAppReleaseLabel();
  const { collapsed, mobileOpen, closeMobile, toggleMobile, toggleCollapsed } = useAppShell();
  const shellWidthClass = "w-[var(--shell-sidebar-width)]";
  
  const menuItems: MenuItem[] = [
    { icon: LayoutDashboard, label: "İş merkezi", href: "/#overview" },
    ...(canCreateRequest(currentUser.role) ? [{ icon: Ticket, label: "Yeni kayıt", href: "/request" }] : []),
    ...(canViewIncomingTickets(currentUser.role) ? [{ icon: ClipboardList, label: "Görevler ve onaylar", href: "/incoming-tickets" }] : []),
    ...(canViewOutgoingTickets(currentUser.role) ? [{ icon: ListChecks, label: "Açtığım kayıtlar", href: "/tickets" }] : []),
    ...(canViewReports(currentUser.role) ? [{ icon: LineChart, label: "Süreç raporları", href: "/reports" }] : []),
    ...(canViewGateBoard(currentUser.unitName) ? [{ icon: DoorOpen, label: "Nizamiye", href: "/gate" }] : []),
    ...(hasAdminAccess ? [{ icon: Shield, label: "Yönetim", href: "/admin" }] : []),
  ];

  return (
    <>
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeMobile}
            className="fixed inset-0 z-40 bg-slate-950/72 backdrop-blur-sm lg:hidden"
          />
        )}
      </AnimatePresence>

      <div
        className={cn(
          "hidden lg:block",
          shellWidthClass
        )}
      >
        <aside className={cn("fixed left-0 top-0 h-screen pr-3 transition-[width] duration-[var(--motion-base)] ease-[var(--ease-emphasized)]", shellWidthClass)}>
          <SidebarContent collapsed={collapsed} pathname={pathname} menuItems={menuItems} releaseLabel={releaseLabel} onToggleCollapsed={toggleCollapsed} />
        </aside>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.aside
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-50 lg:hidden"
          >
            <div className="flex h-full flex-col overflow-hidden bg-[hsl(var(--color-sidebar))] text-[hsl(var(--color-foreground))]">
              <div className="flex items-center justify-between bg-[hsl(var(--color-sidebar))] px-5 py-5 text-[hsl(var(--color-foreground))]">
                <div className="space-y-1">
                  <p className="text-xs font-medium uppercase tracking-[0.22em] text-[hsl(var(--color-muted-foreground))]">İş akış yönetimi</p>
                  <p className="text-lg font-semibold text-[hsl(var(--color-foreground))]">{currentUser.fullName}</p>
                  <p className="text-sm text-[hsl(var(--color-muted-foreground))]">
                    {currentUser.unitName ? `${getRoleLabel(currentUser.role)} • ${currentUser.unitName}` : getRoleLabel(currentUser.role)}
                  </p>
                </div>
                <HoverLabel label="Menüyü kapat" side="left">
                  <Button variant="ghost" size="icon" onClick={toggleMobile} aria-label="Menüyü kapat" className="h-11 w-11 rounded-2xl bg-[hsl(var(--surface-2))] text-[hsl(var(--color-foreground))] hover:bg-[hsl(var(--surface-hover))]">
                    <X className="h-5 w-5" />
                  </Button>
                </HoverLabel>
              </div>
              <SidebarContent
                collapsed={false}
                pathname={pathname}
                menuItems={menuItems}
                releaseLabel={releaseLabel}
                isMobile
                onNavigate={closeMobile}
              />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}

function SidebarContent({
  collapsed,
  pathname,
  menuItems,
  releaseLabel,
  isMobile = false,
  onNavigate,
  onToggleCollapsed,
}: {
  collapsed: boolean;
  pathname: string;
  menuItems: MenuItem[];
  releaseLabel: string | null;
  isMobile?: boolean;
  onNavigate?: () => void;
  onToggleCollapsed?: () => void;
}) {
  return (
    <motion.div
      layout
      transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
      className={cn(
        "relative flex h-full flex-col overflow-hidden",
        isMobile ? "bg-transparent" : "rounded-none"
      )}
      style={!isMobile ? { boxShadow: "none" } : undefined}
    >
      {!isMobile ? (
        <div className="bg-[hsl(var(--color-sidebar))] px-3 py-4 text-[hsl(var(--color-foreground))]">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              {(!collapsed || isMobile) && (
                <motion.div
                  initial={false}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -8 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                  className="flex min-h-10 min-w-0 items-center justify-center"
                >
                  <div className="min-w-0 text-center">
                    <p className="truncate text-[11px] font-medium uppercase tracking-[0.24em] text-[hsl(var(--color-muted-foreground))]">İş akış yönetimi</p>
                  </div>
                </motion.div>
              )}
              <motion.button
                type="button"
                onClick={onToggleCollapsed}
                className={cn(
                  "focus-ring inline-flex shrink-0 items-center justify-center transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)]",
                  "bg-[hsl(var(--surface-2))] text-[hsl(var(--color-foreground))] hover:bg-[hsl(var(--surface-hover))]",
                  collapsed ? "h-10 w-10 rounded-xl" : "h-9 w-9 rounded-xl"
                )}
                whileTap={{ scale: 0.98 }}
                aria-label={collapsed ? "Sidebar'ı genişlet" : "Sidebar'ı daralt"}
              >
                <motion.span
                  animate={{ rotate: collapsed ? 180 : 0 }}
                  transition={{ duration: 0.18, ease: "easeInOut" }}
                  className="inline-flex"
                >
                  <ChevronLeft className="h-4 w-4" />
                </motion.span>
              </motion.button>
          </div>
        </div>
      ) : null}

      <nav
        className={cn(
          "native-scroll flex-1 space-y-1",
          isMobile
            ? "bg-[hsl(var(--color-sidebar))] px-4 pb-5 pt-3 dark:bg-[hsl(var(--color-sidebar))]"
            : "bg-[hsl(var(--color-sidebar))] px-2.5 pb-3 pt-1 dark:bg-[hsl(var(--color-sidebar))]"
        )}
      >
        {menuItems.map((item) => {
          const isAnchor = item.href.includes("#");
          const isActive = isAnchor
            ? pathname === item.href.split("#")[0]
            : item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          return (
            <motion.div
              layout
              key={`${item.label}-${item.href}`}
              className={cn(
                "group relative",
                collapsed && !isMobile ? "flex justify-center" : ""
              )}
            >
              <Link
                href={item.href}
                onClick={onNavigate}
                title={collapsed && !isMobile ? item.label : undefined}
                aria-label={collapsed && !isMobile ? item.label : undefined}
                className={cn(
                  "relative flex items-center gap-3 rounded-xl text-sm transition-[background-color,color,border-color] duration-[var(--motion-fast)] ease-[var(--ease-standard)]",
                isActive
                  ? "bg-[hsl(var(--surface-selected))] text-[hsl(var(--color-foreground))]"
                  : "text-[hsl(var(--color-foreground))] hover:bg-[hsl(var(--surface-hover))] hover:text-[hsl(var(--color-foreground))]",
                collapsed && !isMobile ? "justify-center px-0 py-2.5" : "px-3 py-2.5",
                isMobile ? "min-h-11 px-4" : ""
              )}
              >
                <span
                  className={cn(
                    "flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-lg transition-[background-color,color] duration-[var(--motion-fast)] ease-[var(--ease-standard)]",
                    isActive
                      ? "bg-[hsl(var(--surface-selected))] text-[hsl(var(--color-foreground))]"
                      : "bg-transparent text-[hsl(var(--color-foreground))] group-hover:bg-[hsl(var(--surface-2))] group-hover:text-[hsl(var(--color-foreground))]"
                  )}
                >
                  <item.icon className="h-[18px] w-[18px] shrink-0" />
                </span>
                {(!collapsed || isMobile) && (
                  <motion.div
                    initial={false}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <span className="min-w-0 flex-1 truncate font-medium tracking-[0.01em]">{item.label}</span>
                    {isMobile ? <ArrowUpRight className="h-4 w-4 shrink-0 opacity-50" /> : null}
                    {item.badge ? (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs",
                          isActive ? "bg-[hsl(var(--color-accent))] text-[hsl(var(--color-primary))]" : "bg-white/10 text-white"
                        )}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </motion.div>
                )}
              </Link>
              {collapsed && !isMobile ? (
                <div className="pointer-events-none absolute left-[calc(100%+0.75rem)] top-1/2 z-20 -translate-y-1/2 rounded-lg border border-border/70 bg-card px-3 py-2 text-xs font-medium text-foreground opacity-0 shadow-[var(--shadow-sm)] transition duration-[var(--motion-fast)] ease-[var(--ease-standard)] group-hover:opacity-100 group-focus-within:opacity-100">
                  {item.label}
                </div>
              ) : null}
            </motion.div>
          );
        })}
      </nav>

      {releaseLabel && !collapsed && !isMobile ? (
        <div className="bg-[hsl(var(--color-sidebar))] px-3 pb-4 pt-2 dark:bg-[hsl(var(--color-sidebar))]">
          <div className="text-xs text-[hsl(var(--color-muted-foreground))]">{releaseLabel}</div>
        </div>
      ) : null}
    </motion.div>
  );
}

function getRoleLabel(role: UserRole) {
  if (role === UserRole.ADMIN) return "Sistem yöneticisi";
  if (role === UserRole.DIRECTOR) return "Direktör";
  if (role === UserRole.MANAGER) return "Müdür";
  if (role === UserRole.UNIT_MANAGER) return "Departman yöneticisi";
  return "Personel";
}
