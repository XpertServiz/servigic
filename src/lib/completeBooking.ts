// Completing a booking: the one place it happens, for the customer's "Work done" (api/bookings/[id]/confirm) and for the
// automatic completion 24 hours after the pro marked the job done (lib/expiry.ts). Both charge the commission ONCE: the status
// moves DONE -> COMPLETED with a conditional update, so a double tap, a second phone or the auto-complete running at the same
// time finds nothing left to complete and charges nothing.
import { walletLimitsForProvider } from "@/lib/walletLimits";
import { syncLeadForUser } from "@/lib/leads";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notify";
import { getPaymentMode } from "@/lib/featureFlags";
import { postJournalEntryInPkr, SYSTEM_ACCOUNTS } from "@/lib/accounting/postJournalEntry";
import { recomputeProviderStanding } from "@/lib/providerStanding";
import { onBookingCompleted } from "@/lib/referrals";
import type { Booking } from "@prisma/client";

/** Returns the completed booking, or null when it was not (or no longer) waiting in DONE. */
export async function completeBooking(booking: Booking, opts: { auto?: boolean } = {}) {
  const id = booking.id;
  const paymentMode = await getPaymentMode();
  const now = new Date().toISOString();

  const updated = await prisma.$transaction(async (tx) => {
    const claimed = await tx.booking.updateMany({
      where: { id, status: "DONE" },
      data: { status: "COMPLETED", timeline: { ...(booking.timeline as object), COMPLETED: now, ...(opts.auto ? { AUTO_COMPLETED: now } : {}) } },
    });
    if (claimed.count !== 1) return null;
    await tx.job.update({ where: { id: booking.jobId }, data: { status: "COMPLETED" } });
    await tx.providerProfile.update({ where: { id: booking.providerId }, data: { jobsCompleted: { increment: 1 } } });
    if (paymentMode === "PROTECTED") {
      await tx.payout.upsert({
        where: { bookingId: id },
        update: {},
        create: { bookingId: id, providerId: booking.providerId, amountPKR: booking.payoutPKR, method: "EASYPAISA" },
      });
    }
    return tx.booking.findUnique({ where: { id } });
  });
  if (!updated) return null;

  // Pro CRM: a Pro with a completed job is "active" (matched to his lead by phone).
  const doer = await prisma.providerProfile.findUnique({ where: { id: booking.providerId }, select: { userId: true } });
  if (doer) await syncLeadForUser(doer.userId, "ACTIVE").catch((e) => console.error("[leads]", e));

  if (paymentMode === "CASH_WALLET") {
    // Commission debt is recognized here, at completion — not at bid
    // acceptance — so a booking that later gets disputed/cancelled before
    // reaching COMPLETED never provisions debt for a job that didn't happen.
    // The customer paid the pro in cash, so any discount the customer got (referral welcome discount, referral
    // booking credit, the PKR 50 rewarded-ad discount) means the pro collected LESS than the agreed price.
    // Servigic funds every such discount: the pro owes the full commission as usual, and the discount amount is
    // credited to the pro's wallet as its own line, so the pro's earnings are unaffected.
    const commissionDuePKR = booking.commissionPKR;
    const discountFundedPKR = booking.rewardDiscountPKR;
    const wallet = await prisma.proWallet.upsert({
      where: { providerId: booking.providerId },
      update: {},
      create: {
        providerId: booking.providerId,
        ceilingPKR: (await walletLimitsForProvider(booking.providerId)).ceiling,
      },
    });
    if (commissionDuePKR > 0) {
      await prisma.$transaction([
        prisma.proWallet.update({
          where: { id: wallet.id },
          data: { balancePKR: { decrement: commissionDuePKR }, unsettledJobCount: { increment: 1 } },
        }),
        prisma.commissionLedgerEntry.create({
          data: {
            walletId: wallet.id,
            type: "COMMISSION_DEBIT",
            amountPKR: commissionDuePKR,
            bookingId: booking.id,
            memo: `Commission owed — booking ${booking.id.slice(0, 8)}`,
          },
        }),
      ]);
      await postJournalEntryInPkr({
        memo: `Commission recognized (cash-after-job) — booking ${booking.id.slice(0, 8)}`,
        source: "AUTO_CASH_WALLET_COMMISSION_DEBIT",
        referenceId: booking.id,
        lines: [
          { accountCode: SYSTEM_ACCOUNTS.PRO_WALLET_RECEIVABLE, debitPKR: commissionDuePKR },
          { accountCode: SYSTEM_ACCOUNTS.COMMISSION_INCOME, creditPKR: commissionDuePKR },
        ],
      });
    }
    if (discountFundedPKR > 0) {
      await prisma.$transaction([
        prisma.proWallet.update({ where: { id: wallet.id }, data: { balancePKR: { increment: discountFundedPKR } } }),
        prisma.commissionLedgerEntry.create({
          data: {
            walletId: wallet.id,
            type: "DISCOUNT_CREDIT",
            amountPKR: discountFundedPKR,
            bookingId: booking.id,
            memo: `Customer discount funded by Servigic — you collected PKR ${discountFundedPKR.toLocaleString()} less in cash (booking ${booking.id.slice(0, 8)})`,
          },
        }),
      ]);
      await postJournalEntryInPkr({
        memo: `Customer discount funded by Servigic — booking ${booking.id.slice(0, 8)}`,
        source: "AUTO_REFERRAL_DISCOUNT",
        referenceId: booking.id,
        lines: [
          { accountCode: "5000", debitPKR: discountFundedPKR },
          { accountCode: SYSTEM_ACCOUNTS.PRO_WALLET_RECEIVABLE, creditPKR: discountFundedPKR },
        ],
      }).catch((e) => console.error("[discount] journal entry failed", e));
    }
    await recomputeProviderStanding(booking.providerId);
  }

  await notify({
    userId: booking.providerUserId,
    type: "JOB_COMPLETED",
    title: opts.auto ? "Job completed automatically" : paymentMode === "PROTECTED" ? "Job confirmed complete — payout queued" : "Job confirmed complete",
    body:
      paymentMode === "PROTECTED"
        ? `PKR ${booking.payoutPKR.toLocaleString()} will be sent to your payout account.`
        : `${opts.auto ? "The customer did not answer within 24 hours, so the job was completed automatically. " : ""}Collect PKR ${(booking.totalPKR - booking.rewardDiscountPKR).toLocaleString()} directly from the customer — Servigic doesn't collect this payment. Commission of PKR ${booking.commissionPKR.toLocaleString()} has been added to your wallet balance${booking.rewardDiscountPKR > 0 ? `, and Servigic credited PKR ${booking.rewardDiscountPKR.toLocaleString()} for the customer discount` : ""}.`,
    linkUrl: `/pro/earnings`,
    channels: ["whatsapp"],
  });
  if (opts.auto) {
    await notify({
      userId: booking.customerId,
      type: "STATUS_UPDATE",
      title: "Job completed",
      body: "Your job was completed automatically 24 hours after the pro marked it done. If something is wrong, open the booking and report a problem.",
      linkUrl: `/bookings/${id}`,
      pushData: { bookingId: id },
    }).catch(() => null);
  }

  // Completed (and paid for, in this payment mode): this may be the job that earns a referral reward.
  await onBookingCompleted({ id: booking.id, customerId: booking.customerId, providerUserId: booking.providerUserId, providerId: booking.providerId });

  return updated;
}
