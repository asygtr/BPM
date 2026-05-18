import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth-options";
import { roleHasPermission } from "@/lib/role-permissions";

export default async function OperationTypesPage() {
  const session = await getAuthSession();
  if (!session?.user?.id || !(await roleHasPermission(session.user.role, "operation-types.manage"))) {
    redirect("/");
  }

  redirect("/admin?tab=operation-types");
}
