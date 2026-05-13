"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAuthSession } from "@/lib/auth-options";

export async function markNotificationReadAndOpen(formData: FormData) {
  const notificationId = (formData.get("notificationId") as string | null) ?? "";
  const href = (formData.get("href") as string | null) ?? "/";

  const session = await getAuthSession();
  const userId = session?.user?.id;

  if (!userId || !notificationId) {
    redirect(href);
  }

  await prisma.userNotification.updateMany({
    where: {
      id: notificationId,
      userId,
      readAt: null,
    },
    data: {
      readAt: new Date(),
    },
  });

  revalidatePath("/");
  revalidatePath("/incoming-tickets");
  revalidatePath("/tickets");

  redirect(href);
}

export async function markAllNotificationsRead() {
  const session = await getAuthSession();
  const userId = session?.user?.id;

  if (!userId) {
    return;
  }

  await prisma.userNotification.updateMany({
    where: {
      userId,
      readAt: null,
    },
    data: {
      readAt: new Date(),
    },
  });

  revalidatePath("/");
  revalidatePath("/incoming-tickets");
  revalidatePath("/tickets");
}
