import { effectiveCommissionPct, getFoundingRule } from "@/lib/foundingPro";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { getTimelineDurationMinutes } from "@/lib/jobDuration";
import { getPaymentMode } from "@/lib/featureFlags";
import { computeRevealStage, contactStage, phoneVisible } from "@/lib/reveal";
import { cancelFeeRates, feeFor } from "@/lib/cancelFee";
import { visitView } from "@/lib/visitCharge";
import { claimView, guaranteeWindow } from "@/lib/guarantee";
import { guaranteeOn, proVerificationOn } from "@/lib/features";
import { honestyView, paymentView } from "@/lib/paymentCheck";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("CUSTOMER", "PROVIDER");
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const booking = await prisma.booking.findUnique({
    where: { id },
    include: {
      job: { include: { category: true } },
      bid: { select: { estimatedPartsNote: true } },
      providerProfile: true,
      providerUser: { select: { name: true, phone: true } },
      customer: { select: { name: true, phone: true } },
      payment: true,
      dispute: true,
      review: true,
      customerReview: true,
      visitCharge: true,
      guaranteeClaim: true,
    },
  });

  const isCustomer = booking?.customerId === auth.session.user.id;
  const isProvider = booking?.providerUserId === auth.session.user.id;
  if (!booking || (!isCustomer && !isProvider)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const revealStage = computeRevealStage(booking.status, booking.job.urgency);
  const unlocked = revealStage === "FULL";
  const paymentMode = await getPaymentMode();

  return NextResponse.json({
    booking: {
      id: booking.id,
      status: booking.status,
      paymentMode,
      totalPKR: booking.totalPKR,
      estimatedPartsNote: booking.bid.estimatedPartsNote,
      payoutPKR: booking.payoutPKR,
      commissionPKR: booking.commissionPKR,
      // Customer ad-reward discount already taken off this booking (PKR, 0 if none).
      // The customer pays the pro totalPKR - rewardDiscountPKR.
      rewardDiscountPKR: booking.rewardDiscountPKR,
      commissionPct: booking.priceAfterVisit ? (booking.commissionPct ?? 0) : effectiveCommissionPct(booking.providerProfile, await getFoundingRule()),
      // Booked from a "price after visit" bid: no price (totalPKR 0) until the customer accepts the one the pro names at the home.
      priceAfterVisit: booking.priceAfterVisit === true,
      areaLabel: booking.job.areaLabel,
      // ISO timestamps keyed by status (CONFIRMED, ON_MY_WAY, ... ) — drives the
      // in-progress timer and ETA on the redesigned screens.
      timeline: booking.timeline,
      completionPhotoUrl: booking.completionPhotoUrl,
      // What cancelling right now would cost the customer (0 until the pro is on the way), shown in the cancel window.
      cancelFeeIfCancelledPKR: isCustomer ? feeFor(booking.status, booking.totalPKR, await cancelFeeRates()) : 0,
      cancelFeePKR: booking.cancelFeePKR,
      // Visit charge from the accepted bid, and what happened if the pro asked a higher price at the home.
      visitChargePKR: booking.visitChargePKR,
      visit: visitView(booking.visitCharge),
      // Honest payment check (Customer 55 / Pro 51): the agreed cash, this side's answer, the other side's only once both answered.
      amountCheck: paymentView(booking, isCustomer ? "CUSTOMER" : "PROVIDER"),
      // Hadees cards: only for a Pakistan booking (the job's market on the server) while an admin has them switched on.
      honesty: await honestyView(booking.job),
      jobsCompleted: booking.providerProfile.jobsCompleted,
      jobTitle: booking.job.title,
      categoryIcon: booking.job.category.icon,
      jobLat: booking.job.lat,
      jobLng: booking.job.lng,
      exactAddress: unlocked ? booking.job.exactAddress : null,
      paymentDeadline: booking.paymentDeadline,
      paymentStatus: booking.payment?.status ?? null,
      otherPartyName: unlocked
        ? isCustomer
          ? booking.providerUser.name
          : booking.customer.name
        : isCustomer
          ? `Pro #${booking.providerProfile.serialNumber}`
          : "Customer",
      otherPartyPhone: unlocked && phoneVisible(booking.status) ? (isCustomer ? booking.providerUser.phone : booking.customer.phone) : null,
      // The pro's photo, shown to the customer together with his name and number (when he is on the way), so the customer
      // recognises him at the door. Plus his verification level and rating.
      proPhotoUrl: unlocked && isCustomer ? booking.providerProfile.selfieUrl : null,
      proVerificationLevel: isCustomer ? booking.providerProfile.verificationLevel : null,
      // Badges (FEATURE_PRO_VERIFICATION): "Verified" = ID + selfie approved, "Police verified" = police certificate approved.
      proBadges: isCustomer && proVerificationOn() ? { verified: booking.providerProfile.isVerified, police: Boolean(booking.providerProfile.policeVerifiedAt) } : null,
      // Servigic Guarantee (FEATURE_GUARANTEE): the period, whether "the problem came back" can be reported now, and the claim.
      guarantee: guaranteeOn() ? { ...guaranteeWindow(booking, Boolean(booking.guaranteeClaim)), claim: await claimView(booking.guaranteeClaim) } : null,
      proRating: isCustomer ? { avg: booking.providerProfile.ratingAvg, count: booking.providerProfile.ratingCount } : null,
      hasReview: isCustomer ? Boolean(booking.review) : Boolean(booking.customerReview),
      // After the job is done the contact card closes (number hidden), see lib/reveal.ts.
      revealStage: contactStage(booking.status, booking.job.urgency),
      // Back-compat alias — migrate every reader off this in favor of
      // revealStage; kept only so any not-yet-updated client doesn't hard-break.
      unlocked,
      // Total: from admin payment confirmation to job completion. Work:
      // from "Start Work" to "Job Done" specifically — the two spans the
      // spec asked to surface at the rating stage.
      totalDurationMinutes: getTimelineDurationMinutes(booking.timeline, "CONFIRMED", "COMPLETED"),
      workDurationMinutes: getTimelineDurationMinutes(booking.timeline, "WORKING", "DONE"),
      dispute: booking.dispute
        ? {
            reason: booking.dispute.reason,
            resolution: booking.dispute.resolution,
            notes: booking.dispute.notes,
            openedById: booking.dispute.openedById,
          }
        : null,
    },
  });
}
