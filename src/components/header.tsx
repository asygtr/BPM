"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  Bell,
  LogOut,
  Menu,
  Moon,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/theme-provider";
import { useAppShell } from "@/components/app-shell";
import { UserRole } from "@prisma/client";
import { signOut } from "next-auth/react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { markAllNotificationsRead, markNotificationReadAndOpen } from "@/app/actions/notifications";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type HeaderNotification = {
  id: string;
  title: string;
  description: string;
  href: string;
};

export function Header({
  currentUser,
  notifications,
}: {
  currentUser: {
    fullName: string;
    role: UserRole;
    windowsUsername: string | null;
    unitName?: string | null;
  };
  notifications: HeaderNotification[];
}) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { mobileOpen, toggleMobile } = useAppShell();
  const pathname = usePathname();
  const prefersReducedMotion = useReducedMotion();
  const unreadCount = notifications.length;
  const notificationLabel =
    unreadCount > 0 ? `${unreadCount} bildirim var` : "Bildirim yok";
  const activeTaskCount = unreadCount;
  const areaLabel = getAreaLabel(pathname);
  const roleLabel = getRoleLabel(currentUser.role);
  const contextLabel = currentUser.unitName ? `${roleLabel} • ${currentUser.unitName}` : roleLabel;

  return (
    <motion.header
      initial={prefersReducedMotion ? false : { opacity: 0, y: -14 }}
      animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
      transition={prefersReducedMotion ? undefined : { duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
      className={cn(
        "elevated-toolbar fixed left-0 right-0 top-0 z-40 flex h-16 items-center gap-3 px-4 transition-[left,transform,opacity,background-color,border-color] duration-[var(--motion-base)] ease-[var(--ease-emphasized)] md:px-5 lg:left-[var(--shell-header-left)]",
        mobileOpen && "max-lg:hidden"
      )}
    >
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={toggleMobile}
          aria-label="Menüyü aç"
        >
          <Menu className="h-5 w-5" />
        </Button>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold text-foreground">{currentUser.fullName}</p>
              <span className="hidden rounded-full border border-[hsl(var(--color-accent))] bg-[hsl(var(--color-accent)/0.32)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-foreground/80 sm:inline">
                {contextLabel}
              </span>
            </div>
            <p className="truncate text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              {areaLabel} {activeTaskCount > 0 ? `• ${activeTaskCount} bildirim var` : "• yeni hareket yok"}
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={() => {
            const nextTheme =
              (theme === "system" ? resolvedTheme : theme) === "dark" ? "light" : "dark";
            setTheme(nextTheme);
          }}
          className="h-9 w-9 rounded-2xl border-border/80 bg-background/70"
          aria-label="Temayı değiştir"
        >
          <Sun className="hidden h-4 w-4 dark:block" />
          <Moon className="h-4 w-4 dark:hidden" />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative h-9 w-9 rounded-2xl border border-border/80 bg-background/70" aria-label={notificationLabel}>
              <Bell className="h-4 w-4" />
              {unreadCount > 0 ? (
                <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold text-white">
                  {Math.min(unreadCount, 9)}
                </span>
              ) : null}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80 rounded-2xl border border-border/80 bg-card/95 p-2 shadow-[var(--shadow-lg)]">
            <DropdownMenuLabel className="px-3 py-2">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p>Öncelikli hareketler</p>
                  <p className="text-xs font-normal text-muted-foreground">
                    {unreadCount > 0 ? `${unreadCount} kayıt dikkat bekliyor` : "Yeni hareket yok"}
                  </p>
                </div>
                {unreadCount > 0 ? (
                  <form action={markAllNotificationsRead}>
                    <button type="submit" className="text-[11px] font-medium text-muted-foreground transition hover:text-foreground">
                      Tümünü okundu say
                    </button>
                  </form>
                ) : null}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {notifications.length === 0 ? (
              <div className="px-3 py-4 text-sm text-muted-foreground">
                Şu anda takip etmeniz gereken yeni bir hareket yok.
              </div>
            ) : (
              notifications.map((notification) => (
                <DropdownMenuItem key={notification.id} className="rounded-xl p-0">
                  <form action={markNotificationReadAndOpen} className="block w-full">
                    <input type="hidden" name="notificationId" value={notification.id} />
                    <input type="hidden" name="href" value={notification.href} />
                    <button type="submit" className="block w-full rounded-xl px-3 py-3 text-left">
                    <p className="text-sm font-medium text-foreground">{notification.title}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      {notification.description}
                    </p>
                    </button>
                  </form>
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 rounded-2xl border-border/80 bg-background/70"
          onClick={() => signOut({ callbackUrl: "/" })}
          aria-label="Çıkış yap"
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </motion.header>
  );
}

function getRoleLabel(role: UserRole) {
  if (role === UserRole.ADMIN) return "Sistem yöneticisi";
  if (role === UserRole.DIRECTOR) return "Direktör";
  if (role === UserRole.MANAGER) return "Müdür";
  if (role === UserRole.UNIT_MANAGER) return "Departman yöneticisi";
  return "Personel";
}

function getAreaLabel(pathname: string) {
  if (pathname.startsWith("/incoming-tickets")) return "Görev ve onay alanı";
  if (pathname.startsWith("/tickets")) return "Açtığınız kayıtlar";
  if (pathname.startsWith("/request")) return "Yeni kayıt alanı";
  if (pathname.startsWith("/reports")) return "Süreç raporları";
  if (pathname.startsWith("/admin")) return "Yönetim alanı";
  if (pathname.startsWith("/gate")) return "Nizamiye ekranı";
  return "İş merkezi";
}
