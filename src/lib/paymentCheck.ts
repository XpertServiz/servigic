// Honest payment check (Customer 55 / Pro 51).
//
// After the pro marks the job done, the customer says how much he paid and the pro says how much he received. Neither sees the
// other's answer until both have answered. Every answer equal to the agreed price = MATCHED, the job closes as normal. Any
// difference = REVIEW (Admin > Payment checks, with both amounts, reasons, chat and photos). The commission is charged on the
// agreed price when the job is completed, as always; if an admin decides on another amount, the commission is corrected ONCE.
// Older apps never send an amount: their jobs complete exactly as before.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notify";
import { getMarkets, marketForCity, marketForPoint } from "@/lib/marketConfig";
import { postJournalEntryInPkr, SYSTEM_ACCOUNTS } from "@/lib/accounting/postJournalEntry";

export type HonestyCard = { ur: string; refUr: string; en: string; refEn: string };
export type HonestyConfig = { enabled: boolean; cardA: HonestyCard; cardB: HonestyCard };

// The exact wording the owner approved. Shown only when an admin switches the cards on (off until then).
export const DEFAULT_HONESTY: HonestyConfig = {
  enabled: false,
  cardA: {
    ur: "رسول اللہ ﷺ نے فرمایا (مفہوم): اگر خریدنے والا اور بیچنے والا سچ بولیں اور بات صاف بیان کریں تو ان کے سودے میں برکت دی جاتی ہے، اور اگر وہ چھپائیں اور جھوٹ بولیں تو ان کے سودے کی برکت مٹا دی جاتی ہے۔",
    refUr: "حوالہ: صحیح بخاری، حدیث نمبر 2079",
    en: "The Messenger of Allah ﷺ said (meaning): If the buyer and seller speak the truth and make things clear, their deal is blessed. If they hide things and lie, its blessing is wiped out.",
    refEn: "Reference: Sahih al-Bukhari, Hadith No. 2079",
  },
  cardB: {
    ur: "رسول اللہ ﷺ نے فرمایا (مفہوم): مسلمان اپنی طے کی ہوئی شرطوں پر قائم رہتے ہیں۔",
    refUr: "حوالہ: سنن ابی داؤد، حدیث نمبر 3594",
    en: "The Messenger of Allah ﷺ said (meaning): Muslims keep to the conditions they have agreed.",
    refEn: "Reference: Sunan Abi Dawud, Hadith No. 3594",
  },
};

export async function getHonestyConfig(): Promise<HonestyConfig> {
  const s = await prisma.siteSettings.findUnique({ where: { id: "singleton" }, select: { honestyCards: true } }).catch(() => null);
  const v = (s?.honestyCards ?? null) as Partial<HonestyConfig> | null;
  if (!v) return DEFAULT_HONESTY;
  return {
    enabled: v.enabled === true,
    cardA: { ...DEFAULT_HONESTY.cardA, ...(v.cardA ?? {}) },
    cardB: { ...DEFAULT_HONESTY.cardB, ...(v.cardB ?? {}) },
  };
}

/** The booking's country, from the job's place on the server (its market). Never the phone's GPS or language. Null = unknown. */
export async function bookingCountry(job: { lat: number; lng: number; city: string }): Promise<string | null> {
  let markets = await getMarkets().catch(() => []);
  // The cached list can be empty outside a request (or on a cold cache error): read it directly then.
  if (markets.length === 0) markets = await getMarkets({ fresh: true }).catch(() => []);
  const m = marketForPoint(markets, { lat: job.lat, lng: job.lng }, job.city) ?? marketForCity(markets, job.city);
  return m?.countryCode ?? null;
}

/** What the apps get: the cards only for a Pakistan booking while they are switched on; otherwise null (the plain note is shown). */
export async function honestyView(job: { lat: number; lng: number; city: string }) {
  const cfg = await getHonestyConfig();
  const country = cfg.enabled ? await bookingCountry(job) : null;
  return { cards: cfg.enabled && country === "PK" ? { a: cfg.cardA, b: cfg.cardB } : null };
}

type B = {
  id: string;
  totalPKR: number;
  rewardDiscountPKR: number;
  customerPaidPKR: number | null;
  customerPaidReason: string | null;
  proReceivedPKR: number | null;
  proReceivedReason: string | null;
  paymentCheck: string | null;
  paymentDecidedPKR: number | null;
};

/** The cash the customer was to hand the pro: the agreed price less any Servigic-funded discount. */
export const agreedCash = (b: { totalPKR: number; rewardDiscountPKR: number }) => Math.max(0, b.totalPKR - b.rewardDiscountPKR);

/** For one side: the agreed amount, his own answer, and the other side's answer only once both have answered. */
export function paymentView(b: B, role: "CUSTOMER" | "PROVIDER") {
  const mine = role === "CUSTOMER" ? b.customerPaidPKR : b.proReceivedPKR;
  const theirs = role === "CUSTOMER" ? b.proReceivedPKR : b.customerPaidPKR;
  const both = b.customerPaidPKR != null && b.proReceivedPKR != null;
  return {
    agreedPKR: agreedCash(b),
    mine,
    mineReason: role === "CUSTOMER" ? b.customerPaidReason : b.proReceivedReason,
    otherAnswered: theirs != null,
    other: both ? theirs : null,
    check: b.paymentCheck,
    decidedPKR: b.paymentDecidedPKR,
  };
}

/** Saves one side's answer (once) and re-checks. Returns an error message, or null when saved. */
export async function recordPaymentAmount(bookingId: string, role: "CUSTOMER" | "PROVIDER", amountPKR: number, reason: string | null): Promise<string | null> {
  const b = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!b) return "Booking not found";
  const agreed = agreedCash(b);
  if (amountPKR !== agreed && !(reason && reason.trim().length >= 3)) return "Please say why the amount is different.";
  const data =
    role === "CUSTOMER"
      ? { customerPaidPKR: amountPKR, customerPaidReason: amountPKR === agreed ? null : reason!.trim(), customerPaidAt: new Date() }
      : { proReceivedPKR: amountPKR, proReceivedReason: amountPKR === agreed ? null : reason!.trim(), proReceivedAt: new Date() };
  const done = await prisma.booking.updateMany({ where: { id: bookingId, ...(role === "CUSTOMER" ? { customerPaidPKR: null } : { proReceivedPKR: null }) }, data });
  if (done.count !== 1) return "You have already entered the amount for this job.";
  await evaluatePaymentCheck(bookingId);
  return null;
}

/** MATCHED when every answer so far equals the agreed price and both answered; REVIEW as soon as any answer differs. */
export async function evaluatePaymentCheck(bookingId: string) {
  const b = await prisma.booking.findUnique({ where: { id: bookingId }, include: { job: { select: { title: true } } } });
  if (!b || b.paymentCheck === "RESOLVED") return;
  const agreed = agreedCash(b);
  const answers = [b.customerPaidPKR, b.proReceivedPKR].filter((x): x is number => x != null);
  if (answers.length === 0) return;
  const differs = answers.some((a) => a !== agreed);
  const next = differs ? "REVIEW" : answers.length === 2 ? "MATCHED" : null;
  if (!next || next === b.paymentCheck) return;
  const moved = await prisma.booking.updateMany({ where: { id: bookingId, paymentCheck: b.paymentCheck }, data: { paymentCheck: next } });
  if (moved.count !== 1 || next !== "REVIEW") return;
  const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
  const fmt = (n: number | null) => (n == null ? "not answered yet" : `PKR ${n.toLocaleString()}`);
  await Promise.allSettled(
    admins.map((a) =>
      notify({
        userId: a.id,
        type: "SYSTEM",
        title: "Payment amounts differ",
        body: `"${b.job.title}": agreed PKR ${agreed.toLocaleString()}, customer says ${fmt(b.customerPaidPKR)}, pro says ${fmt(b.proReceivedPKR)}.`,
        linkUrl: "/admin/payment-checks",
        channels: ["email"],
      }),
    ),
  );
}

/**
 * Admin decision on a payment in review. If the decided cash differs from the agreed cash and a commission was charged for this
 * job, the commission is corrected ONCE at the same rate (more owed: a commission line; less: a credit line). Never twice.
 */
export async function resolvePaymentCheck(bookingId: string, adminId: string, decidedPKR: number, note: string | null): Promise<{ ok: true; correctionPKR: number } | { ok: false; error: string }> {
  const b = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!b) return { ok: false, error: "Booking not found" };
  if (b.paymentCheck !== "REVIEW") return { ok: false, error: "This payment is not waiting for review." };
  const claimed = await prisma.booking.updateMany({
    where: { id: bookingId, paymentCheck: "REVIEW", commissionCorrectionPKR: null },
    data: { paymentCheck: "RESOLVED", paymentDecidedPKR: decidedPKR, paymentDecidedAt: new Date(), paymentDecidedById: adminId, paymentDecisionNote: note },
  });
  if (claimed.count !== 1) return { ok: false, error: "Already decided." };

  const agreed = agreedCash(b);
  if (decidedPKR === agreed || b.commissionPKR === 0 || b.totalPKR <= 0) {
    await prisma.booking.update({ where: { id: bookingId }, data: { commissionCorrectionPKR: 0 } });
    return { ok: true, correctionPKR: 0 };
  }
  // Only a job whose commission actually reached the wallet is corrected.
  const charged = await prisma.commissionLedgerEntry.findFirst({ where: { bookingId, type: "COMMISSION_DEBIT" }, select: { walletId: true } });
  const newTotal = decidedPKR + b.rewardDiscountPKR;
  const rate = b.commissionPKR / b.totalPKR;
  const newCommission = Math.round(newTotal * rate);
  const delta = charged ? newCommission - b.commissionPKR : 0;
  await prisma.$transaction([
    prisma.booking.update({
      where: { id: bookingId },
      data: { commissionCorrectionPKR: delta, ...(charged ? { totalPKR: newTotal, commissionPKR: newCommission, payoutPKR: newTotal - newCommission } : {}) },
    }),
    ...(charged && delta !== 0
      ? [
          prisma.proWallet.update({ where: { id: charged.walletId }, data: { balancePKR: delta > 0 ? { decrement: delta } : { increment: -delta } } }),
          prisma.commissionLedgerEntry.create({
            data: {
              walletId: charged.walletId,
              type: delta > 0 ? "COMMISSION_DEBIT" : "ADJUSTMENT",
              amountPKR: Math.abs(delta),
              bookingId,
              memo: `Commission corrected after the payment check: job price PKR ${newTotal.toLocaleString()} (was PKR ${b.totalPKR.toLocaleString()}) - booking ${bookingId.slice(0, 8)}`,
            },
          }),
        ]
      : []),
  ]);
  if (charged && delta !== 0) {
    await postJournalEntryInPkr({
      memo: `Commission correction after payment check - booking ${bookingId.slice(0, 8)}`,
      source: "AUTO_CASH_WALLET_COMMISSION_DEBIT",
      referenceId: bookingId,
      lines:
        delta > 0
          ? [
              { accountCode: SYSTEM_ACCOUNTS.PRO_WALLET_RECEIVABLE, debitPKR: delta },
              { accountCode: SYSTEM_ACCOUNTS.COMMISSION_INCOME, creditPKR: delta },
            ]
          : [
              { accountCode: SYSTEM_ACCOUNTS.COMMISSION_INCOME, debitPKR: -delta },
              { accountCode: SYSTEM_ACCOUNTS.PRO_WALLET_RECEIVABLE, creditPKR: -delta },
            ],
    }).catch((e) => console.error("[payment-check journal]", e));
  }
  return { ok: true, correctionPKR: delta };
}

/**
 * Reminders after the job was marked done (rule: remind, then the existing 24-hour auto-complete applies): about 2 hours and
 * 12 hours after "done", to whichever side has not entered the amount yet. Runs with the job-health cron.
 */
export async function sendPaymentReminders(): Promise<number> {
  const since = new Date(Date.now() - 48 * 3600 * 1000);
  const rows = await prisma.booking.findMany({
    where: {
      updatedAt: { gt: since },
      OR: [{ paymentReminders: null }, { paymentReminders: { lt: 2 } }],
      AND: [{ OR: [{ status: "DONE" }, { status: "COMPLETED", proReceivedPKR: null }] }],
    },
    select: { id: true, status: true, timeline: true, paymentReminders: true, customerId: true, providerUserId: true, customerPaidPKR: true, proReceivedPKR: true },
    take: 200,
  });
  let sent = 0;
  for (const b of rows) {
    const doneAt = (b.timeline as Record<string, string> | null)?.DONE;
    if (!doneAt) continue;
    const hours = (Date.now() - new Date(doneAt).getTime()) / 3600000;
    if (hours > 26) continue;
    const stage = b.paymentReminders ?? 0;
    const due = stage === 0 ? hours >= 2 : hours >= 12;
    if (!due) continue;
    const moved = await prisma.booking.updateMany({ where: { id: b.id, OR: [{ paymentReminders: null }, { paymentReminders: stage }] }, data: { paymentReminders: stage + 1 } });
    if (moved.count !== 1) continue;
    if (b.status === "DONE" && b.customerPaidPKR == null) {
      await notify({ userId: b.customerId, type: "STATUS_UPDATE", title: "Is the work done?", body: "Please confirm the job and the amount you paid the pro. It takes a few seconds.", linkUrl: `/bookings/${b.id}`, pushData: { bookingId: b.id } }).catch(() => null);
      sent++;
    }
    if (b.proReceivedPKR == null) {
      await notify({ userId: b.providerUserId, type: "STATUS_UPDATE", title: "How much did you receive?", body: "Enter the amount the customer paid you for this job (update the app if you do not see this step).", linkUrl: `/pro/bookings/${b.id}`, pushData: { bookingId: b.id } }).catch(() => null);
      sent++;
    }
  }
  return sent;
}

// Admin flags only (no automatic punishment): a pro is flagged when any of these reaches FLAG_AT.
export const PRO_FLAG_AT = { mismatches: 3, lateCancels: 3, hiddenNumbers: 3 };

/** Per pro (profile id): payment mismatches, cancellations by the pro after arriving, and chat messages with a hidden number. */
export async function proRiskFlags(providerIds: string[]) {
  const out = new Map<string, { mismatches: number; lateCancels: number; hiddenNumbers: number; reasons: string[] }>();
  if (providerIds.length === 0) return out;
  const pros = await prisma.providerProfile.findMany({ where: { id: { in: providerIds } }, select: { id: true, userId: true } });
  const byUser = new Map(pros.map((p) => [p.userId, p.id]));
  const [mism, cancels, hidden] = await Promise.all([
    prisma.booking.groupBy({ by: ["providerId"], where: { providerId: { in: providerIds }, paymentCheck: { in: ["REVIEW", "RESOLVED"] } }, _count: { _all: true } }),
    prisma.cancellationEvent.findMany({ where: { cancelledByRole: "PROVIDER", booking: { providerId: { in: providerIds } } }, select: { booking: { select: { providerId: true, timeline: true } } } }),
    prisma.message.groupBy({ by: ["senderId"], where: { scrubHit: true, senderId: { in: [...byUser.keys()] } }, _count: { _all: true } }),
  ]);
  const get = (id: string) => out.get(id) ?? { mismatches: 0, lateCancels: 0, hiddenNumbers: 0, reasons: [] as string[] };
  for (const r of mism) out.set(r.providerId, { ...get(r.providerId), mismatches: r._count._all });
  for (const c of cancels) {
    if (!(c.booking.timeline as Record<string, string> | null)?.ARRIVED) continue;
    const s = get(c.booking.providerId);
    out.set(c.booking.providerId, { ...s, lateCancels: s.lateCancels + 1 });
  }
  for (const h of hidden) {
    const pid = byUser.get(h.senderId);
    if (pid) out.set(pid, { ...get(pid), hiddenNumbers: h._count._all });
  }
  for (const s of out.values()) {
    if (s.mismatches >= PRO_FLAG_AT.mismatches) s.reasons.push(`${s.mismatches} payment mismatches`);
    if (s.lateCancels >= PRO_FLAG_AT.lateCancels) s.reasons.push(`${s.lateCancels} cancellations after arriving`);
    if (s.hiddenNumbers >= PRO_FLAG_AT.hiddenNumbers) s.reasons.push(`${s.hiddenNumbers} chat messages with a hidden number`);
  }
  return out;
}
