import { unstable_cache, revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { priceGuideMinJobs, priceGuideOn } from "@/lib/features";

// Fair price guide ("Karachi mein aam qeemat: Rs 800 - 1,500"), shown on Post Job and on the pro's Make Offer screen.
// A guide only: an offer above or below the range is never blocked. Numbers per category / sub-service / city come from
// PriceGuideItem (Admin > Price guide): MANUAL = the admin's range, AUTO = the 25th-75th percentile of the final agreed
// price of completed jobs in the last 90 days (recalculated nightly by recomputeFairPrices, never on a page view; the
// admin's range is used until there are PRICE_GUIDE_MIN_JOBS jobs), HIDDEN = nothing shown.
// All items of a city are read in one query and cached for an hour (cleared when an admin saves), so a page view costs nothing.

export type FairRange = { min: number; max: number; source: "manual" | "auto"; city: string };
type Item = { categoryId: string; subServiceId: string; mode: string; manualMinPKR: number | null; manualMaxPKR: number | null; autoMinPKR: number | null; autoMaxPKR: number | null; autoSample: number };

const cityItems = unstable_cache(
  async (city: string): Promise<Item[]> =>
    prisma.priceGuideItem.findMany({
      where: { city: { equals: city, mode: "insensitive" } },
      select: { categoryId: true, subServiceId: true, mode: true, manualMinPKR: true, manualMaxPKR: true, autoMinPKR: true, autoMaxPKR: true, autoSample: true },
    }),
  ["price-guide-city"],
  { revalidate: 3600, tags: ["price-guide"] },
);

export function bustPriceGuideCache() {
  try {
    revalidateTag("price-guide", "max");
  } catch {
    // outside a request (scripts): the one-hour cache runs out by itself
  }
}

/** The range an item shows right now, or null. */
export function effectiveRange(i: Item, minJobs = priceGuideMinJobs()): Omit<FairRange, "city"> | null {
  if (i.mode === "HIDDEN") return null;
  const manual = i.manualMinPKR != null && i.manualMaxPKR != null && i.manualMaxPKR >= i.manualMinPKR && i.manualMinPKR > 0 ? { min: i.manualMinPKR, max: i.manualMaxPKR, source: "manual" as const } : null;
  if (i.mode === "MANUAL") return manual;
  const auto = i.autoSample >= minJobs && i.autoMinPKR != null && i.autoMaxPKR != null ? { min: i.autoMinPKR, max: i.autoMaxPKR, source: "auto" as const } : null;
  return auto ?? manual;
}

export async function fairPriceFor(categoryId: string, subServiceId: string | null | undefined, city: string | null | undefined): Promise<FairRange | null> {
  if (!priceGuideOn() || !city) return null;
  const items = await cityItems(city.trim()).catch(() => [] as Item[]);
  if (subServiceId) {
    const sub = items.find((i) => i.categoryId === categoryId && i.subServiceId === subServiceId);
    if (sub?.mode === "HIDDEN") return null;
    const r = sub ? effectiveRange(sub) : null;
    if (r) return { ...r, city };
  }
  const cat = items.find((i) => i.categoryId === categoryId && i.subServiceId === "");
  const r = cat ? effectiveRange(cat) : null;
  return r ? { ...r, city } : null;
}

/** p-th percentile (0..1) of sorted numbers, linear between neighbours. */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}
export const round100 = (n: number) => Math.max(100, Math.round(n / 100) * 100);

/** Nightly: the 25th-75th percentile per category / sub-service / city from completed jobs of the last 90 days. */
export async function recomputeFairPrices(now = new Date()) {
  const since = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const bookings = await prisma.booking.findMany({
    where: { status: "COMPLETED", updatedAt: { gte: since } },
    select: { totalPKR: true, job: { select: { categoryId: true, subServiceId: true, city: true } } },
  });
  const groups = new Map<string, { categoryId: string; subServiceId: string; city: string; prices: number[] }>();
  const add = (categoryId: string, subServiceId: string, city: string, price: number) => {
    const key = `${categoryId}|${subServiceId}|${city}`;
    const g = groups.get(key) ?? { categoryId, subServiceId, city, prices: [] };
    g.prices.push(price);
    groups.set(key, g);
  };
  for (const b of bookings) {
    if (b.totalPKR <= 0) continue;
    add(b.job.categoryId, "", b.job.city, b.totalPKR);
    if (b.job.subServiceId) add(b.job.categoryId, b.job.subServiceId, b.job.city, b.totalPKR);
  }

  const minJobs = priceGuideMinJobs();
  let ready = 0;
  const seen = new Set<string>();
  for (const g of groups.values()) {
    const sorted = [...g.prices].sort((a, b) => a - b);
    const enough = sorted.length >= minJobs;
    const lo = enough ? round100(percentile(sorted, 0.25)) : null;
    const hi = enough ? Math.max(lo ?? 0, round100(percentile(sorted, 0.75))) : null;
    if (enough) ready++;
    const where = { categoryId_subServiceId_city: { categoryId: g.categoryId, subServiceId: g.subServiceId, city: g.city } };
    const data = { autoMinPKR: lo, autoMaxPKR: hi, autoSample: sorted.length, autoUpdatedAt: now };
    // Only enough jobs create a new row (the admin table should not fill with empty rows); existing rows always update.
    if (enough) await prisma.priceGuideItem.upsert({ where, create: { categoryId: g.categoryId, subServiceId: g.subServiceId, city: g.city, ...data }, update: data });
    else await prisma.priceGuideItem.updateMany({ where: { categoryId: g.categoryId, subServiceId: g.subServiceId, city: g.city }, data });
    seen.add(`${g.categoryId}|${g.subServiceId}|${g.city}`);
  }
  // Items with no completed jobs in the window any more lose their automatic range.
  const stale = await prisma.priceGuideItem.findMany({ where: { autoSample: { gt: 0 } }, select: { id: true, categoryId: true, subServiceId: true, city: true } });
  const gone = stale.filter((i) => !seen.has(`${i.categoryId}|${i.subServiceId}|${i.city}`)).map((i) => i.id);
  if (gone.length) await prisma.priceGuideItem.updateMany({ where: { id: { in: gone } }, data: { autoMinPKR: null, autoMaxPKR: null, autoSample: 0, autoUpdatedAt: now } });
  bustPriceGuideCache();
  return { groups: groups.size, ready, cleared: gone.length };
}
