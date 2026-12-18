import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { notify } from "@/lib/notify";
import { effectiveCommissionPct, getFoundingRule } from "@/lib/foundingPro";
import { getTxCurrencyForCity } from "@/lib/txCurrency";
import { scrubContactInfo } from "@/lib/scrub";

// The price at the home (see lib/visitCharge.ts):
//   ASK           pro, arrived or working: "the real price is higher than my bid" (one ask per booking)
//   ACCEPT        customer: the new price stands, the visit charge is waived
//   REFUSE        customer: the job ends here; he pays only the visit charge (cash to the pro), or nothing if it was free
//   PRO_RECEIVED  pro: "I received the visit charge in cash"
//   CONFIRM_PAID  customer: "yes, I paid it"            NOT_PAID: customer: "no, I did not" -> DISPUTED (Admin > Visit charges)
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ASK"), pricePKR: z.number().int().min(1).max(100000000), note: z.string().trim().max(300).optional() }),
  z.object({ action: z.enum(["ACCEPT", "REFUSE", "PRO_RECEIVED", "CONFIRM_PAID", "NOT_PAID"]) }),
]);

const money = (cur: string, n: number) => `${cur} ${n.toLocaleString()}`;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("CUSTOMER", "PROVIDER");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });

  const booking = await prisma.booking.findUnique({ where: { id }, include: { job: true, providerProfile: true, visitCharge: true } });
  const uid = auth.session.user.id;
  const isCustomer = booking?.customerId === uid;
  const isPro = booking?.providerUserId === uid;
  if (!booking || (!isCustomer && !isPro)) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  const v = booking.visitCharge;
  const cur = await getTxCurrencyForCity(booking.job.city);
  const d = parsed.data;
  const now = new Date();
  const proLink = `/pro/bookings/${id}`;
  const customerLink = `/bookings/${id}`;

  if (d.action === "ASK") {
    if (!isPro) return NextResponse.json({ error: "Only the pro can do this" }, { status: 403 });
    if (!["ARRIVED", "WORKING"].includes(booking.status)) return NextResponse.json({ error: "You can do this once you have arrived at the home." }, { status: 400 });
    if (v) return NextResponse.json({ error: "You have already asked a new price on this job." }, { status: 400 });
    if (d.pricePKR <= booking.totalPKR) return NextResponse.json({ error: `The new price must be higher than your bid (${money(cur, booking.totalPKR)}).` }, { status: 400 });
    const created = await prisma.visitCharge.create({
      data: {
        bookingId: id,
        providerId: booking.providerId,
        customerId: booking.customerId,
        city: booking.job.city,
        currency: cur,
        chargePKR: booking.visitChargePKR,
        bidPricePKR: booking.totalPKR,
        askedPricePKR: d.pricePKR,
        note: d.note ? scrubContactInfo(d.note) : null,
      },
    });
    await notify({
      userId: booking.customerId,
      type: "STATUS_UPDATE",
      title: "Your pro asks a different price",
      body:
        booking.visitChargePKR > 0
          ? `New price ${money(cur, d.pricePKR)} (bid was ${money(cur, booking.totalPKR)}). Accept, or refuse and pay only the visit charge of ${money(cur, booking.visitChargePKR)}.`
          : `New price ${money(cur, d.pricePKR)} (bid was ${money(cur, booking.totalPKR)}). Accept, or refuse (the visit was free).`,
      linkUrl: customerLink,
      pushData: { bookingId: id },
    }).catch(() => null);
    return NextResponse.json({ ok: true, visit: created });
  }

  if (!v) return NextResponse.json({ error: "There is no price request on this job." }, { status: 400 });

  if (d.action === "ACCEPT" || d.action === "REFUSE") {
    if (!isCustomer) return NextResponse.json({ error: "Only the customer can do this" }, { status: 403 });
    if (v.status !== "ASKED") return NextResponse.json({ error: "This has already been answered." }, { status: 400 });

    if (d.action === "ACCEPT") {
      // The new price replaces the bid; the commission follows it (a commission-free booking stays free).
      const pct = effectiveCommissionPct(booking.providerProfile, await getFoundingRule());
      const extra = v.askedPricePKR - booking.totalPKR;
      const commissionCut = booking.commissionPKR === 0 ? 0 : Math.round((extra * pct) / 100);
      await prisma.$transaction([
        prisma.visitCharge.update({ where: { id: v.id }, data: { status: "WAIVED", respondedAt: now } }),
        prisma.booking.update({ where: { id }, data: { totalPKR: v.askedPricePKR, commissionPKR: { increment: commissionCut }, payoutPKR: { increment: extra - commissionCut } } }),
      ]);
      await notify({ userId: booking.providerUserId, type: "STATUS_UPDATE", title: "New price accepted", body: `The customer accepted ${money(cur, v.askedPricePKR)}. No visit charge. You can start the work.`, linkUrl: proLink, pushData: { bookingId: id } }).catch(() => null);
      return NextResponse.json({ ok: true, status: "WAIVED" });
    }

    // REFUSE: the job ends; the customer owes only the visit charge (or nothing if the visit was free).
    const status = v.chargePKR > 0 ? "OWED" : "FREE";
    await prisma.$transaction([
      prisma.visitCharge.update({ where: { id: v.id }, data: { status, respondedAt: now } }),
      prisma.booking.update({ where: { id }, data: { status: "CANCELLED", timeline: { ...(booking.timeline as object), CANCELLED: now.toISOString() } } }),
      prisma.job.update({ where: { id: booking.jobId }, data: { status: "CANCELLED" } }),
      prisma.cancellationEvent.create({
        data: {
          bookingId: id,
          cancelledById: uid,
          cancelledByRole: "CUSTOMER",
          reasonCode: "CUSTOMER_PRICE_TOO_HIGH",
          reasonNote: `Refused the price asked at the home (${money(cur, v.askedPricePKR)}, bid ${money(cur, v.bidPricePKR)}). Visit charge ${money(cur, v.chargePKR)}.`,
          // Refusing a higher price is the customer's right: it never counts against him.
          excludedFromCancellerRate: true,
        },
      }),
    ]);
    await notify({
      userId: booking.providerUserId,
      type: "STATUS_UPDATE",
      title: "The customer refused the new price",
      body: v.chargePKR > 0 ? `The job has ended. Collect your visit charge of ${money(cur, v.chargePKR)} in cash, then tap "I received the visit charge".` : "The job has ended. Your visit was free, so there is nothing to collect.",
      linkUrl: proLink,
      pushData: { bookingId: id },
    }).catch(() => null);
    return NextResponse.json({ ok: true, status });
  }

  if (d.action === "PRO_RECEIVED") {
    if (!isPro) return NextResponse.json({ error: "Only the pro can do this" }, { status: 403 });
    if (v.status !== "OWED") return NextResponse.json({ error: "There is no visit charge to collect." }, { status: 400 });
    await prisma.visitCharge.update({ where: { id: v.id }, data: { status: "PRO_MARKED", proMarkedAt: now } });
    await notify({ userId: booking.customerId, type: "STATUS_UPDATE", title: "Did you pay the visit charge?", body: `Your pro says you paid the visit charge of ${money(cur, v.chargePKR)}. Please confirm.`, linkUrl: customerLink, pushData: { bookingId: id } }).catch(() => null);
    return NextResponse.json({ ok: true, status: "PRO_MARKED" });
  }

  // CONFIRM_PAID / NOT_PAID
  if (!isCustomer) return NextResponse.json({ error: "Only the customer can do this" }, { status: 403 });
  if (!["OWED", "PRO_MARKED"].includes(v.status)) return NextResponse.json({ error: "Nothing to confirm." }, { status: 400 });
  const status = d.action === "CONFIRM_PAID" ? "PAID" : "DISPUTED";
  await prisma.visitCharge.update({ where: { id: v.id }, data: { status, confirmedAt: now } });
  if (status === "DISPUTED") {
    await notify({ userId: booking.providerUserId, type: "STATUS_UPDATE", title: "Visit charge disputed", body: "The customer says the visit charge was not paid. Servigic support will look into it.", linkUrl: proLink, pushData: { bookingId: id } }).catch(() => null);
  }
  return NextResponse.json({ ok: true, status });
}
