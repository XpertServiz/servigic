import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/requireRole";
import { resolvePaymentCheck } from "@/lib/paymentCheck";

// Admin > Payment checks: decide the amount really paid. A different amount corrects the commission once (lib/paymentCheck.ts).
const schema = z.object({ decidedPKR: z.number().int().min(0).max(100000000), note: z.string().trim().max(500).optional() });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("ADMIN");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const r = await resolvePaymentCheck(id, auth.session.user.id, parsed.data.decidedPKR, parsed.data.note ?? null);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(r);
}
