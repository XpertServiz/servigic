import { NextResponse } from "next/server";
import { fairPriceFor } from "@/lib/fairPrice";

// Public: the usual price range for a service in a city (Post Job). Read from the hourly cache, never computed here.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const categoryId = url.searchParams.get("categoryId");
  const city = url.searchParams.get("city");
  if (!categoryId || !city) return NextResponse.json({ range: null });
  const range = await fairPriceFor(categoryId, url.searchParams.get("subServiceId"), city);
  return NextResponse.json({ range }, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
}
