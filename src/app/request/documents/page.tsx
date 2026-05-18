import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function RequestDocumentsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string; document?: string }>;
}) {
  const resolvedSearchParams = await searchParams;
  const activeTab =
    resolvedSearchParams?.tab === "process" || resolvedSearchParams?.tab === "library"
      ? resolvedSearchParams.tab
      : "create";
  const query = new URLSearchParams({
    category: "documents",
    tab: activeTab,
  });

  if (resolvedSearchParams?.document) {
    query.set("document", resolvedSearchParams.document);
  }

  redirect(`/request?${query.toString()}`);
}
