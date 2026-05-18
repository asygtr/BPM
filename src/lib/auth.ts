import { cache } from "react";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";

export const getCurrentUser = cache(async () => {
  const session = await getAuthSession();
  const user = session?.user;

  if (!user?.id) {
    return null;
  }

  if (
    !user.name ||
    typeof user.unitId === "undefined" ||
    typeof user.managedUnitId === "undefined"
  ) {
    return prisma.user.findUnique({
      where: { id: user.id },
      include: {
        unit: {
          select: {
            id: true,
            name: true,
          },
        },
        managedUnit: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });
  }

  return {
    id: user.id,
    fullName: user.name ?? "",
    email: user.email ?? "",
    role: user.role,
    windowsUsername: user.windowsUsername ?? null,
    unitId: user.unitId ?? null,
    managedUnitId: user.managedUnitId ?? null,
    unit: user.unitId
      ? {
          id: user.unitId,
          name: user.unitName ?? "",
        }
      : null,
    managedUnit: user.managedUnitId
      ? {
          id: user.managedUnitId,
          name: user.managedUnitName ?? "",
        }
      : null,
  };
});
