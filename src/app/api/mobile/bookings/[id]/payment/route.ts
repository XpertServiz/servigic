import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { recordPaymentAmount } from "@/lib/paymentCheck";

// The pro says how much he received (Pro 51+), once, after marking the job done. The customer answers with "Work done"
// (POST /api/bookings/[id]/confirm with paidPKR) or here if the job was already completed. Neither sees the other's amount
// until both have answered (see lib/paymentCheck.ts).
const schema = z.object({ amountPKR: z.number().int().min(0).max(100000000), reason: z.string().trim().max(300).optional() });
const OPEN_DAYS = 7;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("CUSTOMER", "PROVIDER");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });

  const booking = await prisma.booking.findUnique({ where: { id }, select: { customerId: true, providerUserId: true, status: true, timeline: true } });
  const uid = auth.session.user.id;
  const role = booking?.customerId === uid ? "CUSTOMER" : booking?.providerUserId === uid ? "PROVIDER" : null;
  if (!booking || !role) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (!["DONE", "COMPLETED", "DISPUTED"].includes(booking.status)) return NextResponse.json({ error: "You can enter the amount once the job is marked done." }, { status: 400 });
  const doneAt = (booking.timeline as Record<string, string> | null)?.DONE;
  if (doneAt && Date.now() - new Date(doneAt).getTime() > OPEN_DAYS * 24 * 3600 * 1000) {
    return NextResponse.json({ error: "It is too late to enter the amount for this job." }, { status: 400 });
  }
  const err = await recordPaymentAmount(id, role, parsed.data.amountPKR, parsed.data.reason ?? null);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true });
}
