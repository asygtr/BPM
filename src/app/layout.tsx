import type { Metadata } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { UserRole } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppShellProvider } from "@/components/app-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { AppShellFrame } from "@/components/app-shell-frame";
import { UiConfigProvider } from "@/components/ui-config-provider";
import { getUiConfigView } from "@/lib/app-settings";

const jakartaSans = Plus_Jakarta_Sans({
  variable: "--font-jakarta-sans",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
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
  const currentUser = await getCurrentUser();
  const notifications = currentUser ? await getHeaderNotifications(currentUser.id, currentUser.role, currentUser.unitId) : [];
  const uiConfig = await getUiConfigView();

  return (
    <html lang="tr" suppressHydrationWarning>
      <body
        className={`${jakartaSans.variable} ${geistMono.variable} antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <UiConfigProvider value={uiConfig}>
            {currentUser ? (
              <AppShellProvider>
                <AppShellFrame currentUser={currentUser} notifications={notifications}>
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
