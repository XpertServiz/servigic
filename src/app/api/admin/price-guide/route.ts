import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { bustPriceGuideCache, recomputeFairPrices } from "@/lib/fairPrice";

// Admin > Price guide: save one row (mode + manual range) per category / sub-service / city, or recalculate now.
const rowSchema = z.object({
  categoryId: z.string().min(1),
  subServiceId: z.string().default(""),
  city: z.string().trim().min(2).max(60),
  mode: z.enum(["MANUAL", "AUTO", "HIDDEN"]),
  manualMinPKR: z.number().int().min(0).max(100000000).nullable(),
  manualMaxPKR: z.number().int().min(0).max(100000000).nullable(),
});
const schema = z.union([z.object({ rows: z.array(rowSchema).min(1).max(500) }), z.object({ action: z.literal("RECOMPUTE") })]);

export async function PUT(req: Request) {
  const auth = await requireRole("ADMIN");
  if (!auth.ok) return auth.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  if ("action" in parsed.data) return NextResponse.json(await recomputeFairPrices());

  for (const r of parsed.data.rows) {
    if (r.manualMinPKR != null && r.manualMaxPKR != null && r.manualMaxPKR < r.manualMinPKR) {
      return NextResponse.json({ error: "The maximum must be at least the minimum" }, { status: 400 });
    }
  }
  await prisma.$transaction(
    parsed.data.rows.map((r) =>
      prisma.priceGuideItem.upsert({
        where: { categoryId_subServiceId_city: { categoryId: r.categoryId, subServiceId: r.subServiceId, city: r.city } },
        create: r,
        update: { mode: r.mode, manualMinPKR: r.manualMinPKR, manualMaxPKR: r.manualMaxPKR },
      }),
    ),
  );
  bustPriceGuideCache();
  return NextResponse.json({ ok: true, saved: parsed.data.rows.length });
}
