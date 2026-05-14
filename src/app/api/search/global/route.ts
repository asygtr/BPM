import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { searchGlobal } from "@/lib/global-search";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q") ?? "";

  const results = await searchGlobal(
    {
      id: currentUser.id,
      role: currentUser.role,
      unitId: currentUser.unitId ?? null,
      managedUnitId: currentUser.managedUnit?.id ?? null,
    },
    query
  );

  return NextResponse.json(results);
}
