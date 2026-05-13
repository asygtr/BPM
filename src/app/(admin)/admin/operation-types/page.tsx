import { redirect } from "next/navigation";

export default async function OperationTypesPage() {
  redirect("/admin?tab=operation-types");
}
