import { NextResponse } from "next/server";
import { acceptsJobs, getMarkets } from "@/lib/marketConfig";
import { profileFor } from "@/lib/countryProfile";

// The countries and cities a pro can choose at sign-up (Pro 53+): the cities of every switched-on zone, the country's main
// city first (Karachi, then Lahore ... for Pakistan). `live` = the zone already takes jobs. Public: no account exists yet.
export async function GET() {
  const markets = (await getMarkets()).filter((m) => m.enabled);
  const byCountry = new Map<string, { name: string; live: boolean }[]>();
  for (const m of markets) {
    const list = byCountry.get(m.countryCode) ?? [];
    for (const c of m.cities) if (!list.some((x) => x.name === c)) list.push({ name: c, live: acceptsJobs(m) });
    byCountry.set(m.countryCode, list);
  }
  const countries = [...byCountry.entries()].map(([code, cities]) => {
    const main = profileFor(code).cities;
    const rank = (n: string) => {
      const i = main.findIndex((c) => c.toLowerCase() === n.toLowerCase());
      return i < 0 ? 99 : i;
    };
    return { code, cities: cities.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name)) };
  });
  return NextResponse.json({ countries }, { headers: { "Cache-Control": "public, max-age=300" } });
}
