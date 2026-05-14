import type { Metadata } from "next";
import { Roboto } from "next/font/google";
import "./globals.css";
import { UserRole } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppShellProvider } from "@/components/app-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { AppShellFrame } from "@/components/app-shell-frame";
import { UiConfigProvider } from "@/components/ui-config-provider";
import { getUiConfigView } from "@/lib/app-settings";
import { timeAsync } from "@/lib/performance-monitor";
import { syncServiceTargetAlerts } from "@/lib/service-targets";
import { roleHasPermission } from "@/lib/role-permissions";

const roboto = Roboto({
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "700"],
  variable: "--font-roboto",
  display: "swap",
});

export const metadata: Metadata = {
  title: "İş Akış Yönetimi",
  description: "Kayıt, onay ve operasyon süreçlerini tek merkezde yöneten uygulama",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const currentUser = await timeAsync("layout.get-current-user", () => getCurrentUser());
  if (currentUser) {
    await timeAsync("layout.sync-service-target-alerts", () => syncServiceTargetAlerts(), {
      role: currentUser.role,
    });
  }
  const notifications = currentUser
    ? await timeAsync("layout.header-notifications", () =>
        getHeaderNotifications(currentUser.id, currentUser.role, currentUser.unitId)
      )
    : [];
  const hasAdminAccess = currentUser
    ? await timeAsync("layout.admin-access-check", () => roleHasPermission(currentUser.role, "admin.access"))
    : false;
  const uiConfig = await timeAsync("layout.ui-config", () => getUiConfigView());

  return (
    <html lang="tr" suppressHydrationWarning>
      <body className={`${roboto.variable} antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <UiConfigProvider value={uiConfig}>
            {currentUser ? (
              <AppShellProvider>
                <AppShellFrame currentUser={currentUser} notifications={notifications} hasAdminAccess={hasAdminAccess}>
                  {children}
                </AppShellFrame>
              </AppShellProvider>
            ) : (
              <main>{children}</main>
            )}
          </UiConfigProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

async function getHeaderNotifications(userId: string, role: UserRole, unitId: string | null) {
  void role;
  void unitId;

  const notifications = await prisma.userNotification.findMany({
    where: {
      userId,
      readAt: null,
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  return notifications.map((notification) => ({
    id: notification.id,
    title: notification.title,
    description: notification.description,
    href: notification.href,
  }));
}
