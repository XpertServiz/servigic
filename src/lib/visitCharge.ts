import { prisma } from "@/lib/prisma";
import { marketForCity, marketForPoint, type MarketSnapshot } from "@/lib/marketConfig";

// Visit charges: a pro names, in each bid, what he charges for coming to look (0 = free visit). If at the home he asks
// more than his bid and the customer refuses, the job ends and the customer pays only the visit charge, in cash to the
// pro (who keeps all of it). If the customer accepts the higher price, the visit charge is waived. Limits per market in
// Admin > Visit charges. Servigic receives nothing, so there are no accounting entries.

export type VisitRange = { min: number; max: number };

export function visitRangeFor(markets: MarketSnapshot[], job: { lat: number; lng: number; city: string }): VisitRange {
  const m = marketForPoint(markets, { lat: job.lat, lng: job.lng }, job.city) ?? marketForCity(markets, job.city);
  const max = Math.max(0, m?.visitChargeMax ?? 0);
  return { min: Math.min(Math.max(0, m?.visitChargeMin ?? 0), max), max };
}

/** The usual visit charge for this service in this city (median of the last 90 days' bids), or null with too few bids. */
export async function typicalVisitCharge(categoryId: string, city: string): Promise<number | null> {
  const rows = await prisma.bid
    .findMany({
      where: { job: { categoryId, city }, createdAt: { gt: new Date(Date.now() - 90 * 24 * 3600 * 1000) } },
      select: { visitChargePKR: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    })
    .catch(() => []);
  if (rows.length < 5) return null;
  const v = rows.map((r) => r.visitChargePKR).sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

export const VISIT_STATUSES = ["ASKED", "WAIVED", "OWED", "PRO_MARKED", "PAID", "DISPUTED", "FREE"] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];

/** What the apps get on a booking. */
export function visitView(v: { status: string; chargePKR: number; bidPricePKR: number; askedPricePKR: number; note: string | null; askedAt: Date } | null) {
  return v ? { status: v.status, chargePKR: v.chargePKR, bidPricePKR: v.bidPricePKR, askedPricePKR: v.askedPricePKR, note: v.note, askedAt: v.askedAt } : null;
}
