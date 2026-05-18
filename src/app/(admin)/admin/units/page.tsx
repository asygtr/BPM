import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth-options";
import { roleHasPermission } from "@/lib/role-permissions";

export default async function UnitsPage() {
  const session = await getAuthSession();
  if (!session?.user?.id || !(await roleHasPermission(session.user.role, "units.manage"))) {
    redirect("/");
  }

  redirect("/admin?tab=units");
}
