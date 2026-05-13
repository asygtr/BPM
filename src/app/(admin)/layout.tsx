import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { AdminRouteFrame } from "@/components/admin-route-frame";
import { canAccessAdmin } from "@/lib/permissions";

async function requireAdminAccess() {
  const session = await getAuthSession();
  if (!session?.user?.id) redirect("/api/auth/signin");
  
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true },
  });
  
  if (!user) {
    redirect("/");
  }

  if (!canAccessAdmin(user.role)) {
    redirect("/");
  }
  
  return user;
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdminAccess();

  return <AdminRouteFrame>{children}</AdminRouteFrame>;
}
