import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { bustMarketCache } from "@/lib/marketConfig";
import { VISIT_STATUSES } from "@/lib/visitCharge";

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Admin > Visit charges: the records as CSV (GET ?format=csv&status=).
export async function GET(req: Request) {
  const auth = await requireRole("ADMIN");
  if (!auth.ok) return auth.response;
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const rows = await prisma.visitCharge.findMany({
    where: status && (VISIT_STATUSES as readonly string[]).includes(status) ? { status } : {},
    orderBy: { askedAt: "desc" },
    take: 5000,
    include: { booking: { select: { id: true, job: { select: { title: true, areaLabel: true, category: { select: { name: true } } } }, customer: { select: { name: true, phone: true } }, providerUser: { select: { name: true, phone: true } } } } },
  });
  const head = ["Date", "Booking", "Customer", "Customer phone", "Pro", "Pro phone", "Service", "Area", "City", "Currency", "Bid price", "Asked price", "Visit charge", "Result", "Pro note", "Admin note"];
  const lines = rows.map((r) =>
    [r.askedAt.toISOString(), r.booking.id, r.booking.customer.name, r.booking.customer.phone, r.booking.providerUser.name, r.booking.providerUser.phone, r.booking.job.category.name, r.booking.job.areaLabel, r.city, r.currency, r.bidPricePKR, r.askedPricePKR, r.chargePKR, r.status, r.note, r.adminNote].map(csvCell).join(","),
  );
  return new NextResponse([head.join(","), ...lines].join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="visit-charges-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}

const limitsSchema = z.object({ markets: z.array(z.object({ id: z.string(), min: z.number().int().min(0).max(1000000), max: z.number().int().min(0).max(1000000) })).max(200) });

// Limits per market (PUT { markets: [{ id, min, max }] }).
export async function PUT(req: Request) {
  const auth = await requireRole("ADMIN");
  if (!auth.ok) return auth.response;
  const parsed = limitsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  for (const m of parsed.data.markets) {
    if (m.min > m.max) return NextResponse.json({ error: "The lowest visit charge cannot be above the highest." }, { status: 400 });
  }
  await prisma.$transaction(parsed.data.markets.map((m) => prisma.market.update({ where: { id: m.id }, data: { visitChargeMin: m.min, visitChargeMax: m.max } })));
  bustMarketCache();
  return NextResponse.json({ ok: true });
}
