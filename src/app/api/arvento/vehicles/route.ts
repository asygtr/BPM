import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-options";
import { getArventoSettings, listArventoVehicles } from "@/lib/arvento";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getAuthSession();
  if (!session?.user?.id) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const settings = await getArventoSettings();
  if (!settings) {
    return NextResponse.json({
      vehicles: [],
      available: false,
      message: "Arvento yapılandırılmamış veya devre dışı bırakılmış.",
    });
  }

  try {
    const vehicles = await listArventoVehicles(settings);
    return NextResponse.json({ vehicles });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Arvento araç listesi alınamadı.";
    return NextResponse.json({ message }, { status: 500 });
  }
}
