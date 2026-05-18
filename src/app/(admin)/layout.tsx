import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth-options";
import { AdminRouteFrame } from "@/components/admin-route-frame";
import { roleHasPermission } from "@/lib/role-permissions";

async function requireAdminAccess() {
  const session = await getAuthSession();
  if (!session?.user?.id) redirect("/api/auth/signin");

  if (!(await roleHasPermission(session.user.role, "admin.access"))) {
    redirect("/");
  }

  return session.user;
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdminAccess();

  return <AdminRouteFrame>{children}</AdminRouteFrame>;
}
