import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { upsertBidSchema } from "@/lib/validation/bid";
import { scrubContactInfo } from "@/lib/scrub";
import { notify } from "@/lib/notify";
import { headers } from "next/headers";
import { getMarkets } from "@/lib/marketConfig";
import { faceBlock } from "@/lib/faceCheck";
import { proServesJob, radiusLimitsFor } from "@/lib/dispatch";
import { categoryVisitMax, visitRangeFor } from "@/lib/visitCharge";
import { isOurFile } from "@/lib/privateFiles";
import { voiceProblemOn } from "@/lib/features";
import { getPaymentMode } from "@/lib/featureFlags";

/** After each new offer on an urgent job, the customer has at least this long to accept it. */
const URGENT_OFFER_HOLD_MIN = 30;

export async function POST(req: Request) {
  const auth = await requireRole("PROVIDER");
  if (!auth.ok) return auth.response;

  const body = await req.json();
  const parsed = upsertBidSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { jobId, etaMinutes, message, estimatedPartsNote, visitChargePKR, urgentChargeIncluded } = parsed.data;
  // "Price after visit" (Pro 50+): no price now (stored as 0); the pro names it at the home and the customer accepts it in the
  // app before the work starts. Older apps always send a price and never this flag, so their bids are unchanged.
  const priceAfterVisit = parsed.data.priceAfterVisit === true;
  const pricePKR = priceAfterVisit ? 0 : (parsed.data.pricePKR as number);
  const voice =
    voiceProblemOn() && isOurFile(parsed.data.voiceNoteUrl) ? { voiceNoteUrl: parsed.data.voiceNoteUrl as string, voiceNoteSeconds: parsed.data.voiceNoteSeconds ?? null } : null;

  const profile = await prisma.providerProfile.findUnique({ where: { userId: auth.session.user.id } });
  if (!profile || profile.verificationLevel < 1) {
    return NextResponse.json({ error: "Complete verification before bidding" }, { status: 403 });
  }
  // Face check on app open: no bids without a recent pass (or after 3 failed tries, until an admin approves).
  const face = await faceBlock(auth.session.user.id, profile);
  if (face) return NextResponse.json({ error: face.message, code: face.code }, { status: 403 });
  // Customers recognise their pro at the door by this photo: no bids without a clear, recent photo of the pro.
  if (!profile.selfieUrl) {
    return NextResponse.json(
      { error: "Add a clear, recent photo of yourself to your profile before bidding. Customers use it to recognise you when you arrive.", code: "PHOTO_REQUIRED" },
      { status: 403 },
    );
  }
  if (profile.documentsBlockedAt) {
    return NextResponse.json(
      { error: "A required document has expired. Upload the renewed document in Account > My documents; you can bid again once it is approved.", code: "DOCS_EXPIRED" },
      { status: 403 },
    );
  }
  if (profile.dispatchStatus === "SUSPENDED") {
    return NextResponse.json(
      { error: "Dispatch paused — settle your wallet balance or resolve your cancellation rate to resume" },
      { status: 403 }
    );
  }

  if (profile.activation === "WAITING") {
    return NextResponse.json(
      { error: "You're approved, but jobs haven't opened for your area or trade yet. We'll notify you as soon as they do.", code: "PRO_WAITING" },
      { status: 403 }
    );
  }

  // Protected payment (customer pays up front) needs a price at booking time.
  if (priceAfterVisit && (await getPaymentMode()) === "PROTECTED") {
    return NextResponse.json({ error: "Enter your price: \"Price after visit\" is not available here yet.", code: "PRICE_REQUIRED" }, { status: 400 });
  }

  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job || job.status !== "OPEN") {
    return NextResponse.json({ error: "This job is no longer accepting bids" }, { status: 400 });
  }

  // A pro can only bid on a job he could have been shown: right trade, live zone, SAME COUNTRY, inside his radius.
  const [markets, category, settings, proUser, reqHeaders] = await Promise.all([
    getMarkets(),
    prisma.serviceCategory.findUnique({ where: { id: job.categoryId }, select: { trade: true } }),
    prisma.siteSettings.findUnique({ where: { id: "singleton" } }),
    prisma.user.findUnique({ where: { id: auth.session.user.id }, select: { city: true } }),
    headers(),
  ]);
  const existingBid = await prisma.bid.findUnique({ where: { jobId_providerId: { jobId, providerId: profile.id } }, select: { id: true } });
  if (!existingBid && category) {
    const verdict = proServesJob({
      provider: profile,
      userCity: proUser?.city,
      job,
      trade: category.trade,
      markets,
      limits: radiusLimitsFor(settings, markets, job.city),
      requestCountry: reqHeaders.get("x-vercel-ip-country") || reqHeaders.get("cf-ipcountry"),
    });
    if (!verdict.ok) return NextResponse.json({ error: verdict.message, code: verdict.code === "OTHER_COUNTRY" ? "OTHER_COUNTRY" : "OUT_OF_AREA" }, { status: 403 });
  }

  // The visit charge must sit inside this market's range (Admin > Visit charges). Max 0 = this market has none.
  if (visitChargePKR !== undefined || priceAfterVisit) {
    const range = visitRangeFor(markets, job, await categoryVisitMax(job.categoryId));
    const charge = visitChargePKR ?? 0;
    if (charge > range.max || charge < range.min) {
      return NextResponse.json(
        { error: range.max === 0 ? "Visit charges are not used in this area. Set the visit charge to 0." : `The visit charge must be between ${range.min.toLocaleString()} and ${range.max.toLocaleString()}.`, code: "VISIT_CHARGE_RANGE", range },
        { status: 400 },
      );
    }
  }

  const safeMessage = message ? scrubContactInfo(message) : undefined;

  // Is the pro on another job right now? The customer then sees that he is finishing one before he arrives.
  const busy = Boolean(await prisma.booking.findFirst({ where: { providerUserId: auth.session.user.id, status: { in: ["ON_MY_WAY", "ARRIVED", "WORKING"] } }, select: { id: true } }));

  const alreadyBid = await prisma.bid.findUnique({ where: { jobId_providerId: { jobId, providerId: profile.id } }, select: { id: true } });
  const bid = await prisma.bid.upsert({
    where: { jobId_providerId: { jobId, providerId: profile.id } },
    update: {
      pricePKR,
      etaMinutes,
      message: safeMessage,
      estimatedPartsNote,
      status: "PENDING",
      afterCurrentJob: busy,
      // An older app editing its bid sends no flag and always a price: it is a normal bid again.
      priceAfterVisit: priceAfterVisit ? true : null,
      ...(visitChargePKR !== undefined ? { visitChargePKR } : {}),
      ...(urgentChargeIncluded !== undefined ? { urgentChargeIncluded } : {}),
      ...(voice ?? {}),
    },
    create: {
      jobId,
      providerId: profile.id,
      userId: auth.session.user.id,
      pricePKR,
      etaMinutes,
      message: safeMessage,
      estimatedPartsNote,
      afterCurrentJob: busy,
      visitChargePKR: visitChargePKR ?? 0,
      urgentChargeIncluded: urgentChargeIncluded ?? false,
      priceAfterVisit: priceAfterVisit ? true : null,
      ...(voice ?? {}),
    },
  });

  // Urgent jobs close 30 minutes after posting. An offer that arrives late would leave the customer only a few minutes
  // to accept it, so every new offer keeps the job open for at least 30 more minutes (and re-arms the "closes soon" alert).
  if (!alreadyBid && job.urgency === "EMERGENCY") {
    const minClose = new Date(Date.now() + URGENT_OFFER_HOLD_MIN * 60 * 1000);
    if (job.biddingClosesAt < minClose) {
      await prisma.job.updateMany({ where: { id: jobId, status: "OPEN", biddingClosesAt: { lt: minClose } }, data: { biddingClosesAt: minClose, expiryWarnedAt: null } });
    }
  }

  // The customer's phone rings (own channel + sound) for the FIRST bid only. Later bids update the running count
  // on a quiet channel ("3 pros have bid") so a busy job does not ring again and again. A pro editing an existing
  // bid does not notify the customer again at all.
  if (!alreadyBid) {
    const totalBids = await prisma.bid.count({ where: { jobId, status: { in: ["PENDING", "COUNTERED"] } } });
    const first = totalBids <= 1;
    await notify({
      userId: job.customerId,
      type: "BID_RECEIVED",
      title: first ? "A pro has bid on your job" : `${totalBids} pros have bid on your job`,
      body: first
        ? priceAfterVisit
          ? `Price after visit · ${(visitChargePKR ?? 0) > 0 ? `visit charge PKR ${(visitChargePKR ?? 0).toLocaleString()}` : "free visit"} · ETA ${etaMinutes} min - tap to review`
          : `PKR ${pricePKR.toLocaleString()} · ETA ${etaMinutes} min - tap to review`
        : "Tap to compare prices and choose your pro",
      linkUrl: `/jobs/${jobId}`,
      pushChannelHint: first ? "BID_FIRST" : "BID_MORE",
      pushData: { jobId, bidCount: totalBids },
    });
  }

  return NextResponse.json({ bid });
}
