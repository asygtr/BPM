import { redirect } from "next/navigation";

export default async function WorkflowsPage() {
  redirect("/admin?tab=workflows");
}
