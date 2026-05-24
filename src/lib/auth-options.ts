import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionSettings } from "@/lib/app-settings";
import { hashPassword, verifyPassword } from "@/lib/password";

const providers: NextAuthOptions["providers"] = [
  CredentialsProvider({
    id: "local-login",
    name: "Yerel Giriş",
    credentials: {
      username: { label: "Kullanıcı Adı", type: "text" },
      password: { label: "Şifre", type: "password" },
    },
    async authorize(credentials, req) {
      const adminUsername = process.env.ADMIN_LOGIN_USERNAME?.trim() ?? "admin";
      const adminPassword = process.env.ADMIN_LOGIN_PASSWORD ?? "admin";
      const adminLoginEmail = (process.env.ADMIN_LOGIN_EMAIL ?? "admin@local").toLowerCase();
      const body = (req as { body?: Record<string, unknown> } | undefined)?.body;
      const credentialValues = credentials as Record<string, string | undefined> | undefined;
      const submittedUsername =
        (typeof credentialValues?.username === "string" ? credentialValues.username : null) ??
        (typeof credentialValues?.email === "string" ? credentialValues.email : null) ??
        (typeof body?.username === "string" ? body.username : null) ??
        (typeof body?.email === "string" ? body.email : null) ??
        "";
      const submittedPassword =
        (typeof credentialValues?.password === "string" ? credentialValues.password : null) ??
        (typeof body?.password === "string" ? body.password : null) ??
        "";

      const normalizedSubmittedUsername = submittedUsername.trim().toLowerCase();

      if (
        normalizedSubmittedUsername === adminUsername.toLowerCase() &&
        submittedPassword === adminPassword
      ) {
        const user = await prisma.user.upsert({
          where: { email: adminLoginEmail },
          update: {
            fullName: "Sistem Yöneticisi",
            windowsUsername: null,
            passwordHash: hashPassword(adminPassword),
            role: UserRole.ADMIN,
            isActive: true,
          },
          create: {
            email: adminLoginEmail,
            fullName: "Sistem Yöneticisi",
            windowsUsername: null,
            passwordHash: hashPassword(adminPassword),
            role: UserRole.ADMIN,
            isActive: true,
          },
        });

        return {
          id: user.id,
          name: user.fullName,
          email: user.email,
          role: user.role,
          windowsUsername: user.windowsUsername,
          unitId: user.unitId,
          unitName: null,
          managedUnitId: null,
          managedUnitName: null,
        };
      }

      const user = await prisma.user.findFirst({
        where: {
          isActive: true,
          OR: [
            {
              email: {
                equals: normalizedSubmittedUsername,
                mode: "insensitive",
              },
            },
            {
              windowsUsername: {
                equals: normalizedSubmittedUsername,
                mode: "insensitive",
              },
            },
          ],
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          windowsUsername: true,
          unitId: true,
          managedUnit: {
            select: {
              id: true,
              name: true,
            },
          },
          unit: {
            select: {
              name: true,
            },
          },
          passwordHash: true,
        },
      });

      if (!user || !verifyPassword(submittedPassword, user.passwordHash)) {
        return null;
      }

      return {
        id: user.id,
        name: user.fullName,
        email: user.email,
        role: user.role,
        windowsUsername: user.windowsUsername,
        unitId: user.unitId,
        unitName: user.unit?.name ?? null,
        managedUnitId: user.managedUnit?.id ?? null,
        managedUnitName: user.managedUnit?.name ?? null,
      };
    },
  }),
];

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  session: {
    strategy: "jwt",
    maxAge: 365 * 24 * 60 * 60,
  },
  pages: {
    signIn: "/signin",
  },
  providers,
  callbacks: {
    async jwt({ token, user }) {
      const sessionSettings = await getSessionSettings();
      const nowInSeconds = Math.floor(Date.now() / 1000);
      const sessionMaxAgeSeconds = Math.max(sessionSettings.sessionMaxAgeMinutes, 5) * 60;
      const sessionUpdateAgeSeconds = Math.max(
        Math.min(sessionSettings.sessionUpdateAgeMinutes, sessionSettings.sessionMaxAgeMinutes),
        1
      ) * 60;

      if (user?.id) {
        token.userId = user.id;
        token.role = user.role;
        token.windowsUsername = user.windowsUsername ?? null;
        token.unitId = user.unitId ?? null;
        token.unitName = user.unitName ?? null;
        token.managedUnitId = user.managedUnitId ?? null;
        token.managedUnitName = user.managedUnitName ?? null;
        token.name = user.name ?? null;
        token.email = user.email ?? null;
        token.sessionMaxAgeSeconds = sessionMaxAgeSeconds;
        token.sessionUpdateAgeSeconds = sessionUpdateAgeSeconds;
        token.sessionRefreshedAt = nowInSeconds;
        token.exp = nowInSeconds + sessionMaxAgeSeconds;
        return token;
      }

      const tokenExpiry =
        typeof token.exp === "number"
          ? token.exp
          : typeof token.sessionMaxAgeSeconds === "number"
            ? nowInSeconds + token.sessionMaxAgeSeconds
            : null;

      if (typeof tokenExpiry === "number" && nowInSeconds >= tokenExpiry) {
        return {};
      }

      const lastRefreshAt =
        typeof token.sessionRefreshedAt === "number" ? token.sessionRefreshedAt : nowInSeconds;

      if (nowInSeconds - lastRefreshAt >= sessionUpdateAgeSeconds) {
        token.sessionMaxAgeSeconds = sessionMaxAgeSeconds;
        token.sessionUpdateAgeSeconds = sessionUpdateAgeSeconds;
        token.sessionRefreshedAt = nowInSeconds;
        token.exp = nowInSeconds + sessionMaxAgeSeconds;
      }

      return token;
    },
    async session({ session, token }) {
      if (!session.user || typeof token.userId !== "string" || !token.userId) {
        return session;
      }

      if (session.user) {
        session.user.id = token.userId;
        session.user.role = token.role ?? UserRole.USER;
        session.user.windowsUsername =
          typeof token.windowsUsername === "string" ? token.windowsUsername : null;
        session.user.unitId = typeof token.unitId === "string" ? token.unitId : null;
        session.user.unitName = typeof token.unitName === "string" ? token.unitName : null;
        session.user.managedUnitId =
          typeof token.managedUnitId === "string" ? token.managedUnitId : null;
        session.user.managedUnitName =
          typeof token.managedUnitName === "string" ? token.managedUnitName : null;
        session.user.name = typeof token.name === "string" ? token.name : session.user.name;
        session.user.email = typeof token.email === "string" ? token.email : session.user.email;
      }

      return session;
    },
  },
};

export function getAuthSession() {
  return getServerSession(authOptions);
}
