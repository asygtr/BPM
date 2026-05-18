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
import { GlobalSearch } from "@/components/global-search";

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
  const { mobileOpen, toggleMobile, requestNavigation } = useAppShell();
  const pathname = usePathname();
  const prefersReducedMotion = useReducedMotion();
  const unreadCount = notifications.length;
  const notificationLabel =
    unreadCount > 0 ? `${unreadCount} bildirim var` : "Bildirim yok";
  const themeActionLabel =
    (theme === "system" ? resolvedTheme : theme) === "dark" ? "Açık tema" : "Koyu tema";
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
        "elevated-toolbar fixed left-0 right-0 top-0 z-[var(--z-header)] flex h-16 items-center gap-4 overflow-visible px-4 transition-[left,transform,opacity,background-color,border-color] duration-[var(--motion-base)] ease-[var(--ease-emphasized)] md:px-5 lg:left-[var(--shell-header-left)] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(32rem,40rem)_minmax(0,1fr)] lg:gap-6",
        mobileOpen && "max-lg:hidden"
      )}
    >
      <div className="flex min-w-0 items-center gap-3 lg:pl-2">
        <Button
          variant="ghost"
          className="group min-w-11 justify-start gap-0 overflow-hidden rounded-[var(--radius-md)] px-3 py-0 lg:hidden"
          onClick={toggleMobile}
          aria-label="Menüyü aç"
        >
          <Menu className="h-5 w-5 shrink-0" />
          <span className="max-w-0 overflow-hidden whitespace-nowrap pl-0 opacity-0 transition-[max-width,opacity,padding] duration-[var(--motion-base)] ease-[var(--ease-standard)] group-hover:max-w-20 group-hover:pl-2 group-hover:opacity-100 group-focus-visible:max-w-20 group-focus-visible:pl-2 group-focus-visible:opacity-100">
            Menü
          </span>
        </Button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{currentUser.fullName}</p>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            <p className="truncate">
              {areaLabel} {activeTaskCount > 0 ? `• ${activeTaskCount} bildirim var` : "• yeni hareket yok"}
            </p>
            <span className="hidden h-1 w-1 rounded-full bg-muted-foreground/50 sm:inline-block" />
            <p className="truncate normal-case tracking-[0.04em]">{contextLabel}</p>
          </div>
        </div>
      </div>

      <div className="hidden min-w-0 items-center justify-center lg:flex lg:justify-self-center lg:w-full">
        <GlobalSearch />
      </div>

      <div className="ml-auto flex items-center gap-2 lg:ml-0 lg:justify-self-end">
        <Button
          variant="outline"
          onClick={() => {
            setTheme((theme === "system" ? resolvedTheme : theme) === "dark" ? "light" : "dark");
          }}
          className="group min-w-11 justify-start gap-0 overflow-hidden rounded-[var(--radius-md)] border-border/80 bg-background/70 px-3 py-0 hidden lg:inline-flex"
          aria-label="Temayı değiştir"
        >
          <Sun className="hidden h-4 w-4 shrink-0 dark:block" />
          <Moon className="h-4 w-4 shrink-0 dark:hidden" />
          <span className="max-w-0 overflow-hidden whitespace-nowrap pl-0 opacity-0 transition-[max-width,opacity,padding] duration-[var(--motion-base)] ease-[var(--ease-standard)] group-hover:max-w-24 group-hover:pl-2 group-hover:opacity-100 group-focus-visible:max-w-24 group-focus-visible:pl-2 group-focus-visible:opacity-100">
            {themeActionLabel}
          </span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className={cn(
                "group relative min-w-11 justify-start gap-2 overflow-hidden rounded-[var(--radius-md)] border border-border/80 bg-background/70 pl-3 py-0 hidden lg:inline-flex",
                unreadCount > 0 ? "pr-8" : "pr-2.5"
              )}
              aria-label={notificationLabel}
            >
              <Bell className="h-4 w-4 shrink-0" />
              <span className="max-w-0 shrink-0 overflow-hidden whitespace-nowrap opacity-0 transition-[max-width,opacity] duration-[var(--motion-base)] ease-[var(--ease-standard)] group-hover:max-w-24 group-hover:opacity-100 group-focus-visible:max-w-24 group-focus-visible:opacity-100">
                Bildirimler
              </span>
              {unreadCount > 0 ? (
                <span className="absolute right-1.5 top-1/2 flex h-5 min-w-5 -translate-y-1/2 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-semibold leading-none text-white">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              ) : null}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80 rounded-[var(--radius-lg)] border border-border/80 bg-card/95 p-2 shadow-[var(--shadow-lg)]">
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
                <DropdownMenuItem key={notification.id} className="rounded-[var(--radius-md)] p-0">
                  <form
                    action={markNotificationReadAndOpen}
                    className="block w-full"
                    onSubmit={(event) => {
                      event.preventDefault();
                      requestNavigation({
                        onConfirm: () => HTMLFormElement.prototype.submit.call(event.currentTarget),
                      });
                    }}
                  >
                    <input type="hidden" name="notificationId" value={notification.id} />
                    <input type="hidden" name="href" value={notification.href} />
                    <button type="submit" className="block w-full rounded-[var(--radius-md)] px-3 py-3 text-left">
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
          className="group min-w-11 justify-start gap-0 overflow-hidden rounded-[var(--radius-md)] border-border/80 bg-background/70 px-3 py-0"
          onClick={() => {
            requestNavigation({
              onConfirm: () => {
                signOut({ callbackUrl: "/" });
              },
            });
          }}
          aria-label="Çıkış yap"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span className="max-w-0 overflow-hidden whitespace-nowrap pl-0 opacity-0 transition-[max-width,opacity,padding] duration-[var(--motion-base)] ease-[var(--ease-standard)] group-hover:max-w-20 group-hover:pl-2 group-hover:opacity-100 group-focus-visible:max-w-20 group-focus-visible:pl-2 group-focus-visible:opacity-100">
            Çıkış yap
          </span>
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
