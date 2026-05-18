import { Prisma } from "@prisma/client";
import { pushNotificationToUser } from "@/lib/notification-stream";

export async function createUserNotifications(
  tx: Prisma.TransactionClient,
  notifications: Array<{
    userId: string | null | undefined;
    ticketId?: string | null;
    title: string;
    description: string;
    href: string;
  }>,
) {
  const payload = notifications
    .filter((notification) => notification.userId)
    .map((notification) => ({
      userId: notification.userId as string,
      ticketId: notification.ticketId ?? null,
      title: notification.title,
      description: notification.description,
      href: notification.href,
    }));

  if (payload.length === 0) {
    return;
  }

  await tx.userNotification.createMany({
    data: payload,
  });

  // SSE stream üzerinden bağlı kullanıcılara anlık bildir
  for (const notification of payload) {
    pushNotificationToUser(notification.userId);
  }
}
