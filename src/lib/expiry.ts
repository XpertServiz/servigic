import { completeBooking } from "@/lib/completeBooking";
import { prisma } from "@/lib/prisma";
import { getPaymentMode } from "@/lib/featureFlags";
import { recomputeAllActiveCancellationRates } from "@/lib/cancellationRate";
import { notifyJobsWithoutBids } from "@/lib/jobHealth";
import { expireRequestsWithNotice } from "@/lib/requestLifecycle";

// Auto-expiry side-effects (Master Brief §12): run as a cheap updateMany at
// the top of the relevant page/API load instead of a scheduled cron job.
// Safe to call on every request — the `where` clause makes it idempotent.

// Closing a request always tells the customer, with the option to keep it open (see requestLifecycle.ts).
export async function expireStaleJobBidding() {
  await expireRequestsWithNotice();
}

export async function expireUnpaidBookings() {
  // v6 addendum: under CASH_WALLET, bookings go straight to CONFIRMED and
  // never enter PENDING_PAYMENT, so there's nothing for this sweep to do.
  if ((await getPaymentMode()) === "CASH_WALLET") return;

  const expired = await prisma.booking.findMany({
    where: { status: "PENDING_PAYMENT", paymentDeadline: { lt: new Date() } },
    select: { id: true, jobId: true },
  });
  if (expired.length === 0) return;

  await prisma.$transaction([
    prisma.booking.updateMany({
      where: { id: { in: expired.map((b) => b.id) } },
      data: { status: "EXPIRED" },
    }),
    prisma.job.updateMany({
      where: { id: { in: expired.map((b) => b.jobId) } },
      data: { status: "OPEN" },
    }),
  ]);
}

// 24 hours after the pro marked the job done (the "DONE" time on the timeline; the last change if that is missing), a job the
// customer has not confirmed is completed exactly like a confirmation: the commission is charged once, the job counts for the
// pro, and any payment answers already given stay under the payment check. (Before 2026-12-29 this only changed the status.)
export async function autoConfirmDoneBookings() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const waiting = await prisma.booking.findMany({ where: { status: "DONE" }, take: 100 });
  for (const b of waiting) {
    const doneAt = (b.timeline as Record<string, string> | null)?.DONE;
    const since = doneAt ? new Date(doneAt).getTime() : b.updatedAt.getTime();
    if (since >= cutoff) continue;
    await completeBooking(b, { auto: true }).catch((e) => console.error("[auto-complete]", b.id, e));
  }
}

export async function runExpirySweep() {
  await Promise.all([
    expireStaleJobBidding(),
    expireUnpaidBookings(),
    autoConfirmDoneBookings(),
    recomputeAllActiveCancellationRates(),
    notifyJobsWithoutBids().catch(() => 0),
  ]);
}
