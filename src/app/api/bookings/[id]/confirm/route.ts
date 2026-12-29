import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { z } from "zod";
import { recordPaymentAmount } from "@/lib/paymentCheck";
import { completeBooking } from "@/lib/completeBooking";

// Customer 55+ sends what he paid (and why, when it is not the agreed price). Older apps send nothing: unchanged behaviour.
const paidSchema = z.object({ paidPKR: z.number().int().min(0).max(100000000), reason: z.string().trim().max(300).optional() }).partial();

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("CUSTOMER");
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const booking = await prisma.booking.findUnique({ where: { id } });
  if (!booking || booking.customerId !== auth.session.user.id) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }
  if (booking.status !== "DONE") {
    return NextResponse.json({ error: "This job hasn't been marked done yet" }, { status: 400 });
  }

  // The amount paid is saved first (a missing reason stops here, before anything is completed). The job then completes as
  // always, with the commission on the agreed price; a different amount goes to Admin > Payment checks.
  const paid = paidSchema.safeParse(await req.json().catch(() => ({})));
  if (paid.success && paid.data.paidPKR !== undefined && booking.customerPaidPKR == null) {
    const err = await recordPaymentAmount(id, "CUSTOMER", paid.data.paidPKR, paid.data.reason ?? null);
    if (err) return NextResponse.json({ error: err, code: "PAYMENT_REASON" }, { status: 400 });
  }

  // One shared completion (also used by the 24-hour auto-complete): the commission is charged once, even on a double tap.
  const updated = await completeBooking((await prisma.booking.findUnique({ where: { id } })) ?? booking);
  if (!updated) return NextResponse.json({ error: "This job is already completed." }, { status: 409 });

  return NextResponse.json({ booking: updated });
}
