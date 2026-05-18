import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth-options";
import { roleHasPermission } from "@/lib/role-permissions";

export default async function UsersPage() {
  const session = await getAuthSession();
  if (!session?.user?.id || !(await roleHasPermission(session.user.role, "users.manage"))) {
    redirect("/");
  }

  redirect("/admin?tab=users");
}
