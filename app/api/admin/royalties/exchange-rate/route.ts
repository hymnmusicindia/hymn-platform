import { NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/access";
import { getLatestUsdInrRate } from "@/lib/payout/exchange-rates";

export const runtime = "nodejs";

export async function GET() {
  const admin = await requireAdminPermission("royalties.import");
  if ("error" in admin) return admin.error;
  const rate = await getLatestUsdInrRate();
  return NextResponse.json(rate ? { rate: rate.rate, provider: rate.provider, fetchedAt: rate.fetchedAt.toISOString(), stale: rate.stale } : { rate: null, provider: null, fetchedAt: null, stale: true }, { headers: { "Cache-Control": "private, no-store" } });
}
