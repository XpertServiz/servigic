import { acceptsJobs, getMarkets, marketForCity, type MarketSnapshot } from "@/lib/marketConfig";

// Which trades people get to SEE: only the ones the admin has ticked (Admin > Markets). An unticked trade is hidden everywhere
// (apps, website, pro sign-up) - there is no "coming soon" tile any more. Ticking it again brings it back.

/**
 * The trades switched on for a visitor: their city's market when the city is known, otherwise every open market of their
 * country, otherwise every open market. null = no markets configured at all, so everything stays visible.
 */
export function visibleTradesIn(markets: MarketSnapshot[], country?: string | null, city?: string | null): Set<string> | null {
  if (markets.length === 0) return null;
  const cc = (country ?? "").toUpperCase();
  const byCity = city ? marketForCity(markets, city) : null;
  let pool = byCity && (!cc || byCity.countryCode === cc) ? [byCity] : markets.filter((m) => m.countryCode === cc);
  const open = pool.filter((m) => acceptsJobs(m));
  if (open.length) pool = open;
  if (!pool.length) pool = markets.filter((m) => acceptsJobs(m));
  return new Set(pool.flatMap((m) => Object.entries(m.trades).filter(([, v]) => v.enabled).map(([t]) => t)));
}

export async function visibleTrades(country?: string | null, city?: string | null): Promise<Set<string> | null> {
  return visibleTradesIn(await getMarkets(), country, city);
}

export function onlyVisible<T extends { trade: string }>(list: T[], set: Set<string> | null): T[] {
  return set ? list.filter((x) => set.has(x.trade)) : list;
}

/** For website pages: country and city from the edge headers of this request. */
export async function visibleTradesForRequest(): Promise<Set<string> | null> {
  const { headers } = await import("next/headers");
  const h = await headers();
  const country = h.get("x-vercel-ip-country") || h.get("cf-ipcountry");
  const city = decodeURIComponent(h.get("x-vercel-ip-city") ?? "");
  return visibleTrades(country, city);
}
