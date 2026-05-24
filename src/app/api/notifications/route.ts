import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getAuthSession();
  const userId = session?.user?.id;

  if (!userId) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const notifications = await prisma.userNotification.findMany({
    where: {
      userId,
      readAt: null,
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  return NextResponse.json({
    notifications: notifications.map((notification) => ({
      id: notification.id,
      title: notification.title,
      description: notification.description,
      href: notification.href,
    })),
  });
}
