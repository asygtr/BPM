import { redirect } from "next/navigation";

export default async function UnitsPage() {
  redirect("/admin?tab=units");
}
