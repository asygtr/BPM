import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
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
      };
    },
  }),
];

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/",
  },
  providers,
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        token.userId = user.id;
        token.role = user.role;
        token.windowsUsername = user.windowsUsername ?? null;
        return token;
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = typeof token.userId === "string" ? token.userId : "";
        session.user.role = token.role ?? UserRole.USER;
        session.user.windowsUsername =
          typeof token.windowsUsername === "string" ? token.windowsUsername : null;
      }

      return session;
    },
  },
};

export function getAuthSession() {
  return getServerSession(authOptions);
}
