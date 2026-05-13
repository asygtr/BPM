import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { getAuthSession } from "@/lib/auth-options";

export const getCurrentUser = cache(async () => {
  const session = await getAuthSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  return prisma.user.findUnique({
    where: { id: userId },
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
});
