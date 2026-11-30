import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getCategoryList } from "@/lib/publicData";
import { onlyVisible, visibleTrades } from "@/lib/visibleTrades";

// Public (works before sign-in, e.g. on the sign-up screens): the names and icons of the categories the admin has switched on
// for that country / city (?country=PK&city=Karachi; without them the request's own location is used).
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const h = await headers();
  const asked = q.get("country");
  const country = asked || h.get("x-vercel-ip-country");
  const city = q.get("city") || (asked ? null : decodeURIComponent(h.get("x-vercel-ip-city") ?? ""));
  const [rows, set] = await Promise.all([getCategoryList().catch(() => []), visibleTrades(country, city)]);
  // Only an explicit ?country= may be cached by the CDN (the other answer depends on who is asking).
  const cache = asked ? "public, s-maxage=60, stale-while-revalidate=120" : "private, max-age=60";
  return NextResponse.json({ trades: onlyVisible(rows, set).map((r) => ({ trade: r.trade, name: r.name, icon: r.icon })) }, { headers: { "Cache-Control": cache } });
}
