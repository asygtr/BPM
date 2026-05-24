import "next-auth";
import "next-auth/jwt";
import { UserRole } from "@prisma/client";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      role: UserRole;
      windowsUsername?: string | null;
      unitId?: string | null;
      unitName?: string | null;
      managedUnitId?: string | null;
      managedUnitName?: string | null;
    };
  }

  interface User {
    role: UserRole;
    windowsUsername?: string | null;
    unitId?: string | null;
    unitName?: string | null;
    managedUnitId?: string | null;
    managedUnitName?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId?: string;
    role?: UserRole;
    windowsUsername?: string | null;
    unitId?: string | null;
    unitName?: string | null;
    managedUnitId?: string | null;
    managedUnitName?: string | null;
    name?: string | null;
    email?: string | null;
    exp?: number;
    sessionMaxAgeSeconds?: number;
    sessionUpdateAgeSeconds?: number;
    sessionRefreshedAt?: number;
  }
}
