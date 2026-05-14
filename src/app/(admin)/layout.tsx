import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth-options";
import { prisma } from "@/lib/prisma";
import { AdminRouteFrame } from "@/components/admin-route-frame";
import { roleHasPermission } from "@/lib/role-permissions";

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

  if (!(await roleHasPermission(user.role, "admin.access"))) {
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
