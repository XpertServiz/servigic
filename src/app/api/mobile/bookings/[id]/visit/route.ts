import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { notify } from "@/lib/notify";
import { effectiveCommissionPct, getFoundingRule } from "@/lib/foundingPro";
import { getTxCurrencyForCity } from "@/lib/txCurrency";
import { scrubContactInfo } from "@/lib/scrub";
import { alertIfRefusalFlagged, CUSTOMER_REFUSE_REASONS, PRO_REFUSE_REASONS } from "@/lib/visitCharge";

// The price at the home (see lib/visitCharge.ts):
//   ASK           pro, arrived or working: "the real price is higher than my bid" (one ask per booking)
//   ACCEPT        customer: the new price stands, the visit charge is waived
//   REFUSE        customer: the job ends here; he pays only the visit charge (cash to the pro), or nothing if it was free
//   PRO_RECEIVED  pro: "I received the visit charge in cash"
//   CONFIRM_PAID  customer: "yes, I paid it"            NOT_PAID: customer: "no, I did not" -> DISPUTED (Admin > Visit charges)
//   PRO_REASON    pro, after a refusal: why he thinks it was refused (once)
// "Price after visit" bookings (Booking.priceAfterVisit) have no price until the pro ASKs here; the visit charge is part of the
// price he names, and the commission is set once, from the rate saved at booking, when the customer ACCEPTs.
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ASK"), pricePKR: z.number().int().min(1).max(100000000), note: z.string().trim().max(300).optional() }),
  // The reason is optional: the current Customer app (53) refuses without one.
  z.object({ action: z.literal("REFUSE"), reason: z.enum(CUSTOMER_REFUSE_REASONS).optional() }),
  z.object({ action: z.literal("PRO_REASON"), reason: z.enum(PRO_REFUSE_REASONS) }),
  z.object({ action: z.enum(["ACCEPT", "PRO_RECEIVED", "CONFIRM_PAID", "NOT_PAID"]) }),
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
    const afterVisit = booking.priceAfterVisit === true;
    if (afterVisit) {
      // The visit charge is included in the final price, so the price cannot be lower than it.
      if (d.pricePKR < booking.visitChargePKR) return NextResponse.json({ error: `The price must be at least your visit charge (${money(cur, booking.visitChargePKR)}), which is included in it.`, code: "PRICE_BELOW_VISIT" }, { status: 400 });
    } else if (d.pricePKR <= booking.totalPKR) return NextResponse.json({ error: `The new price must be higher than your bid (${money(cur, booking.totalPKR)}).` }, { status: 400 });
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
      title: afterVisit ? "Your pro has named the price" : "Your pro asks a different price",
      body: afterVisit
        ? booking.visitChargePKR > 0
          ? `Price ${money(cur, d.pricePKR)}, visit charge ${money(cur, booking.visitChargePKR)} included. Accept to start the work, or refuse and pay only the visit charge.`
          : `Price ${money(cur, d.pricePKR)}. Accept to start the work, or refuse (the visit was free).`
        : booking.visitChargePKR > 0
          ? `New price ${money(cur, d.pricePKR)} (bid was ${money(cur, booking.totalPKR)}). Accept, or refuse and pay only the visit charge of ${money(cur, booking.visitChargePKR)}.`
          : `New price ${money(cur, d.pricePKR)} (bid was ${money(cur, booking.totalPKR)}). Accept, or refuse (the visit was free).`,
      linkUrl: customerLink,
      pushData: { bookingId: id },
    }).catch(() => null);
    return NextResponse.json({ ok: true, visit: created });
  }

  if (!v) return NextResponse.json({ error: "There is no price request on this job." }, { status: 400 });

  if (d.action === "PRO_REASON") {
    if (!isPro) return NextResponse.json({ error: "Only the pro can do this" }, { status: 403 });
    if (["ASKED", "WAIVED"].includes(v.status)) return NextResponse.json({ error: "The price was not refused." }, { status: 400 });
    const done = await prisma.visitCharge.updateMany({ where: { id: v.id, proReason: null }, data: { proReason: d.reason } });
    if (done.count !== 1) return NextResponse.json({ error: "You have already given a reason." }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (d.action === "ACCEPT" || d.action === "REFUSE") {
    if (!isCustomer) return NextResponse.json({ error: "Only the customer can do this" }, { status: 403 });
    if (v.status !== "ASKED") return NextResponse.json({ error: "This has already been answered." }, { status: 400 });

    if (d.action === "ACCEPT") {
      const afterVisit = booking.priceAfterVisit === true;
      // Fixed-price bid: the new price replaces the bid and the commission follows the extra (a commission-free booking
      // stays free). Price after visit: the commission is SET (never added) from the rate saved when the pro was chosen.
      const pct = afterVisit ? (booking.commissionPct ?? 0) : effectiveCommissionPct(booking.providerProfile, await getFoundingRule());
      const bookingData = afterVisit
        ? (() => {
            const commissionPKR = Math.round((v.askedPricePKR * pct) / 100);
            return { totalPKR: v.askedPricePKR, commissionPKR, payoutPKR: v.askedPricePKR - commissionPKR };
          })()
        : (() => {
            const extra = v.askedPricePKR - booking.totalPKR;
            const commissionCut = booking.commissionPKR === 0 ? 0 : Math.round((extra * pct) / 100);
            return { totalPKR: v.askedPricePKR, commissionPKR: { increment: commissionCut }, payoutPKR: { increment: extra - commissionCut } };
          })();
      // Only the first answer counts: a double tap (or a second phone) finds the request already answered and changes nothing.
      const answered = await prisma.$transaction(async (tx) => {
        const claim = await tx.visitCharge.updateMany({ where: { id: v.id, status: "ASKED" }, data: { status: "WAIVED", respondedAt: now, respondedById: uid } });
        if (claim.count !== 1) return false;
        await tx.booking.update({ where: { id }, data: bookingData });
        return true;
      });
      if (!answered) return NextResponse.json({ error: "This has already been answered." }, { status: 400 });
      await notify({
        userId: booking.providerUserId,
        type: "STATUS_UPDATE",
        title: afterVisit ? "Price accepted" : "New price accepted",
        body: afterVisit ? `The customer accepted ${money(cur, v.askedPricePKR)}. You can start the work.` : `The customer accepted ${money(cur, v.askedPricePKR)}. No visit charge. You can start the work.`,
        linkUrl: proLink,
        pushData: { bookingId: id },
      }).catch(() => null);
      return NextResponse.json({ ok: true, status: "WAIVED" });
    }

    // REFUSE: the job ends; the customer owes only the visit charge (or nothing if the visit was free).
    const status = v.chargePKR > 0 ? "OWED" : "FREE";
    const reason = d.action === "REFUSE" ? (d.reason ?? null) : null;
    const claim = await prisma.visitCharge.updateMany({ where: { id: v.id, status: "ASKED" }, data: { status, respondedAt: now, respondedById: uid, customerReason: reason } });
    if (claim.count !== 1) return NextResponse.json({ error: "This has already been answered." }, { status: 400 });
    await prisma.$transaction([
      prisma.booking.update({ where: { id }, data: { status: "CANCELLED", timeline: { ...(booking.timeline as object), CANCELLED: now.toISOString() } } }),
      prisma.job.update({ where: { id: booking.jobId }, data: { status: "CANCELLED" } }),
      prisma.cancellationEvent.create({
        data: {
          bookingId: id,
          cancelledById: uid,
          cancelledByRole: "CUSTOMER",
          reasonCode: "CUSTOMER_PRICE_TOO_HIGH",
          reasonNote: `Refused the price asked at the home (${money(cur, v.askedPricePKR)}, ${booking.priceAfterVisit ? "price after visit" : `bid ${money(cur, v.bidPricePKR)}`}). Visit charge ${money(cur, v.chargePKR)}.${reason ? ` Reason: ${reason}.` : ""}`,
          // Refusing a higher price is the customer's right: it never counts against him.
          excludedFromCancellerRate: true,
        },
      }),
    ]);
    await notify({
      userId: booking.providerUserId,
      type: "STATUS_UPDATE",
      title: "The customer refused the new price",
      body: v.chargePKR > 0 ? `The job has ended. Collect your visit charge of ${money(cur, v.chargePKR)} in cash, then tap "I received the visit charge". Tell us why you think the price was refused.` : "The job has ended. Your visit was free, so there is nothing to collect. Tell us why you think the price was refused.",
      linkUrl: proLink,
      pushData: { bookingId: id },
    }).catch(() => null);
    await alertIfRefusalFlagged(booking.providerId, booking.customerId).catch((e) => console.error("[refusal-flag]", e));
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
