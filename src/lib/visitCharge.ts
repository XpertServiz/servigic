import { prisma } from "@/lib/prisma";
import { marketForCity, marketForPoint, type MarketSnapshot } from "@/lib/marketConfig";

// Visit charges: a pro names, in each bid, what he charges for coming to look (0 = free visit). If at the home he asks
// more than his bid and the customer refuses, the job ends and the customer pays only the visit charge, in cash to the
// pro (who keeps all of it). If the customer accepts the higher price, the visit charge is waived. Limits per market in
// Admin > Visit charges. Servigic receives nothing, so there are no accounting entries.

export type VisitRange = { min: number; max: number };

/** `categoryMax` = the service's own ceiling (ServiceCategory.visitChargeMaxPKR); the lower of it and the market's maximum applies. */
export function visitRangeFor(markets: MarketSnapshot[], job: { lat: number; lng: number; city: string }, categoryMax?: number | null): VisitRange {
  const m = marketForPoint(markets, { lat: job.lat, lng: job.lng }, job.city) ?? marketForCity(markets, job.city);
  let max = Math.max(0, m?.visitChargeMax ?? 0);
  if (categoryMax != null && categoryMax >= 0) max = Math.min(max, categoryMax);
  return { min: Math.min(Math.max(0, m?.visitChargeMin ?? 0), max), max };
}

/** The service's own visit-charge ceiling, or null when only the market's limit applies. */
export async function categoryVisitMax(categoryId: string): Promise<number | null> {
  const c = await prisma.serviceCategory.findUnique({ where: { id: categoryId }, select: { visitChargeMaxPKR: true } }).catch(() => null);
  return c?.visitChargeMaxPKR ?? null;
}

// Why a price asked at the home was refused (codes; the apps show them in the user's language).
export const CUSTOMER_REFUSE_REASONS = ["TOO_EXPENSIVE", "COMPARE", "NOT_NOW", "OTHER"] as const;
export const PRO_REFUSE_REASONS = ["FAIR_PRICE_REFUSED", "JOB_BIGGER", "OTHER"] as const;

// A pro whose prices at the home are refused this often (with at least REFUSAL_MIN_ASKS asks) is flagged for the admins.
export const REFUSAL_FLAG_RATE = 0.3;
export const REFUSAL_MIN_ASKS = 5;
const REFUSED = ["OWED", "PRO_MARKED", "PAID", "DISPUTED", "FREE"];

export type RefusalStat = { asks: number; refused: number; rate: number; flagged: boolean };

/** Per pro (profile id), or per customer (user id) with by = "customerId": asks, refusals, rate and whether it is flagged. */
export async function refusalStats(ids?: string[], by: "providerId" | "customerId" = "providerId"): Promise<Map<string, RefusalStat>> {
  const rows = await prisma.visitCharge
    .groupBy({ by: [by, "status"], _count: { _all: true }, where: ids ? { [by]: { in: ids } } : {} })
    .catch(() => []);
  const out = new Map<string, RefusalStat>();
  for (const r of rows as { providerId?: string; customerId?: string; status: string; _count: { _all: number } }[]) {
    const key = (by === "providerId" ? r.providerId : r.customerId) as string;
    const s = out.get(key) ?? { asks: 0, refused: 0, rate: 0, flagged: false };
    s.asks += r._count._all;
    if (REFUSED.includes(r.status)) s.refused += r._count._all;
    out.set(key, s);
  }
  for (const s of out.values()) {
    s.rate = s.asks ? s.refused / s.asks : 0;
    s.flagged = s.asks >= REFUSAL_MIN_ASKS && s.rate >= REFUSAL_FLAG_RATE;
  }
  return out;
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
export function visitView(v: { status: string; chargePKR: number; bidPricePKR: number; askedPricePKR: number; note: string | null; askedAt: Date; respondedAt?: Date | null; customerReason?: string | null; proReason?: string | null } | null) {
  return v
    ? { status: v.status, chargePKR: v.chargePKR, bidPricePKR: v.bidPricePKR, askedPricePKR: v.askedPricePKR, note: v.note, askedAt: v.askedAt, respondedAt: v.respondedAt ?? null, customerReason: v.customerReason ?? null, proReason: v.proReason ?? null }
    : null;
}

/**
 * After a refusal: tells the admins (in the app and by email) the moment a pro or a customer crosses the flag line, so a pro who
 * asks too much on purpose, or a customer who keeps refusing to avoid paying, is noticed without anyone checking the pages.
 * Only on the crossing (the refusal that made the rate reach the line), so it does not repeat on every later refusal.
 */
export async function alertIfRefusalFlagged(providerId: string, customerId: string): Promise<void> {
  const { notify } = await import("@/lib/notify");
  const [pro, cust] = await Promise.all([refusalStats([providerId]), refusalStats([customerId], "customerId")]);
  const crossed = (s: RefusalStat | undefined) => {
    if (!s || !s.flagged) return false;
    // Was it already flagged before this refusal?
    const before = { asks: s.asks, refused: s.refused - 1 };
    return !(before.asks >= REFUSAL_MIN_ASKS && before.refused / before.asks >= REFUSAL_FLAG_RATE);
  };
  const lines: string[] = [];
  const p = pro.get(providerId);
  if (crossed(p)) {
    const prof = await prisma.providerProfile.findUnique({ where: { id: providerId }, select: { serialNumber: true, displayName: true, user: { select: { name: true } } } }).catch(() => null);
    lines.push(`Pro ${prof?.displayName ?? prof?.user.name ?? ""} (Pro #${prof?.serialNumber ?? "?"}): customers refused ${p!.refused} of ${p!.asks} prices asked at the home (${Math.round(p!.rate * 100)}%).`);
  }
  const c = cust.get(customerId);
  if (crossed(c)) {
    const u = await prisma.user.findUnique({ where: { id: customerId }, select: { name: true } }).catch(() => null);
    lines.push(`Customer ${u?.name ?? ""}: refused ${c!.refused} of ${c!.asks} prices asked at the home (${Math.round(c!.rate * 100)}%).`);
  }
  if (!lines.length) return;
  const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
  await Promise.allSettled(
    admins.map((a) => notify({ userId: a.id, type: "SYSTEM", title: "High price-refusal rate", body: lines.join(" "), linkUrl: "/admin/visit-charges", channels: ["email"] })),
  );
}
