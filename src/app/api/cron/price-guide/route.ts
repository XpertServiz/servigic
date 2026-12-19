import { NextResponse } from "next/server";
import { recomputeFairPrices } from "@/lib/fairPrice";
import { priceGuideOn } from "@/lib/features";

// Nightly (.github/workflows/price-guide.yml): recalculates the automatic fair price ranges from completed jobs.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!priceGuideOn()) return NextResponse.json({ skipped: "FEATURE_PRICE_GUIDE is off" });
  return NextResponse.json(await recomputeFairPrices());
}
