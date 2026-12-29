import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { bookingStatusSchema } from "@/lib/validation/booking";
import { notify } from "@/lib/notify";
import { getPaymentMode } from "@/lib/featureFlags";
import { applyAdDiscountToBooking, applyReferralCreditsToBooking, applyReferralWelcomeDiscount } from "@/lib/rewards";

const NEXT_STATUS: Record<string, string> = {
  CONFIRMED: "ON_MY_WAY",
  ON_MY_WAY: "ARRIVED",
  ARRIVED: "WORKING",
  WORKING: "DONE",
};

const STATUS_MESSAGE: Record<string, string> = {
  ON_MY_WAY: "is on the way",
  ARRIVED: "has arrived",
  WORKING: "started working",
  DONE: "marked the job done — please confirm to release payment",
};

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("PROVIDER");
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const body = await req.json();
  const parsed = bookingStatusSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });

  const booking = await prisma.booking.findUnique({ where: { id } });
  if (!booking || booking.providerUserId !== auth.session.user.id) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }
  if (NEXT_STATUS[booking.status] !== parsed.data.status) {
    return NextResponse.json({ error: `Cannot move from ${booking.status} to ${parsed.data.status}` }, { status: 400 });
  }

  // A new price asked at the home must be answered by the customer before the work starts or is marked done.
  if (parsed.data.status === "WORKING" || parsed.data.status === "DONE") {
    const pending = await prisma.visitCharge.findFirst({ where: { bookingId: id, status: "ASKED" }, select: { id: true } });
    if (pending) return NextResponse.json({ error: "Wait for the customer to accept or refuse the new price first.", code: "PRICE_PENDING" }, { status: 409 });
    // "Price after visit": the work starts only after the customer has accepted a price in the app.
    if (booking.priceAfterVisit) {
      const agreed = await prisma.visitCharge.findFirst({ where: { bookingId: id, status: "WAIVED" }, select: { id: true } });
      if (!agreed) return NextResponse.json({ error: "Enter the price first and wait for the customer to accept it in the app.", code: "PRICE_NEEDED" }, { status: 409 });
    }
  }

  // No double-booking: a pro finishes the job he is on (marks it done) before heading to the next one.
  if (parsed.data.status === "ON_MY_WAY") {
    const other = await prisma.booking.findFirst({
      where: { providerUserId: auth.session.user.id, id: { not: id }, status: { in: ["ON_MY_WAY", "ARRIVED", "WORKING"] } },
      select: { id: true },
    });
    if (other) return NextResponse.json({ error: "Finish your current job first (mark it done), then head to the next one.", code: "FINISH_CURRENT_JOB" }, { status: 409 });
  }

  const updated = await prisma.booking.update({
    where: { id },
    data: {
      status: parsed.data.status,
      timeline: { ...(booking.timeline as object), [parsed.data.status]: new Date().toISOString() },
    },
  });

  // Customer ad-reward: the oldest unused PKR 50 credit is applied to the first
  // booking that reaches DONE (cash-after-job mode only). It is funded from
  // Servigic's commission, so the pro's net is unchanged.
  let discountPKR = 0;
  if (parsed.data.status === "DONE" && (await getPaymentMode()) === "CASH_WALLET") {
    discountPKR = await applyAdDiscountToBooking({ id: booking.id, customerId: booking.customerId, commissionPKR: booking.commissionPKR });
    // A referred customer's welcome discount (first job above the minimum) and referral booking credits stack on top.
    discountPKR += await applyReferralWelcomeDiscount({ id: booking.id, customerId: booking.customerId, totalPKR: booking.totalPKR });
    discountPKR += await applyReferralCreditsToBooking({ id: booking.id, customerId: booking.customerId, totalPKR: booking.totalPKR });
  }

  await notify({
    userId: booking.customerId,
    type: "STATUS_UPDATE",
    title: `Your pro ${STATUS_MESSAGE[parsed.data.status]}`,
    body:
      parsed.data.status === "DONE"
        ? discountPKR > 0
          ? `Your reward credit took PKR ${discountPKR} off - pay PKR ${(booking.totalPKR - discountPKR).toLocaleString()} and confirm the job is done.`
          : "Confirm the job is done to release payment."
        : "Track live on your booking page.",
    linkUrl: `/bookings/${id}`,
    channels: ["whatsapp"],
    // On the way / arrived ring on their own high-priority channel; later steps use the normal status channel.
    ...(parsed.data.status === "ON_MY_WAY" ? { pushChannelHint: "PRO_ON_THE_WAY" } : parsed.data.status === "ARRIVED" ? { pushChannelHint: "PRO_ARRIVED" } : {}),
    pushData: { bookingId: id, status: parsed.data.status },
  });

  return NextResponse.json({ booking: updated });
}
