import type { Booking, GuaranteeClaim } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notify";
import { guaranteeDays, guaranteeOn, guaranteeProHours } from "@/lib/features";
import { signedUrl } from "@/lib/privateFiles";
import { scrubContactInfo } from "@/lib/scrub";

// Servigic Guarantee (see GuaranteeClaim in prisma/schema.prisma). The rules in one place, used by the app routes, the
// admin routes and the cron:
//   customer CLAIM          booking COMPLETED, within GUARANTEE_DAYS of completion, one claim per job      -> open
//   pro      ACCEPT         the assigned pro, before respondBy                                            -> pro_accepted
//   pro      DECLINE        -> stays open, escalatedAt set (admin queue)
//   cron     not answered by respondBy -> escalatedAt set (admin queue)
//   admin    REASSIGN       another pro does the rework                                                   -> reassigned
//   pro      PARTS          parts cost (never free by default); the customer approves or declines it
//   pro      DONE           rework finished                                                              -> rework_done
//   customer CONFIRM_FIXED  -> closed        NOT_FIXED -> back to the admin queue (escalatedAt)
//   admin    REJECT(reason) -> rejected      CLOSE -> closed      payDecision / payAmountPKR / adminNote: records only
export const CLAIM_STATUSES = ["open", "pro_accepted", "rework_done", "reassigned", "rejected", "closed"] as const;
export const PAY_DECISIONS = ["SERVIGIC_PAID", "ORIGINAL_PRO_WALLET", "NO_CHARGE"] as const;
export const REJECT_REASONS = ["New problem, not the same work", "Misuse / damage after the job", "Customer's own parts failed", "Outside the guarantee period", "Other"];

const DAY = 24 * 60 * 60 * 1000;

/** When the job was completed (the COMPLETED time in the timeline, else DONE, else the last update). */
export function completedAt(b: Pick<Booking, "timeline" | "updatedAt">): Date {
  const t = (b.timeline ?? {}) as Record<string, string | undefined>;
  const raw = t.COMPLETED ?? t.DONE;
  const d = raw ? new Date(raw) : null;
  return d && !Number.isNaN(d.getTime()) ? d : b.updatedAt;
}

/** The guarantee period of a booking: until when a claim can be made, and whether it can be made right now. */
export function guaranteeWindow(b: Pick<Booking, "status" | "timeline" | "updatedAt">, hasClaim: boolean, now = new Date()) {
  if (!guaranteeOn() || b.status !== "COMPLETED") return { days: guaranteeDays(), until: null as string | null, canClaim: false };
  const until = new Date(completedAt(b).getTime() + guaranteeDays() * DAY);
  return { days: guaranteeDays(), until: until.toISOString(), canClaim: !hasClaim && now < until };
}

export class ClaimError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const proUserId = async (providerId: string) => (await prisma.providerProfile.findUnique({ where: { id: providerId }, select: { userId: true } }))?.userId ?? null;

async function tellAdmins(title: string, body: string, claimId: string) {
  const admins = await prisma.user.findMany({ where: { role: { in: ["ADMIN", "SUPPORT"] } }, select: { id: true }, take: 20 });
  for (const a of admins) await notify({ userId: a.id, type: "STATUS_UPDATE", title, body, linkUrl: `/admin/guarantee/${claimId}` }).catch(() => null);
}

export async function createClaim(bookingId: string, customerUserId: string, input: { note: string; photos: string[]; voiceUrl?: string | null; voiceSeconds?: number | null }) {
  if (!guaranteeOn()) throw new ClaimError("The guarantee is not available right now.", 403);
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: { guaranteeClaim: true, job: { select: { title: true } } } });
  if (!booking || booking.customerId !== customerUserId) throw new ClaimError("Booking not found", 404);
  const win = guaranteeWindow(booking, Boolean(booking.guaranteeClaim));
  if (booking.guaranteeClaim) throw new ClaimError("You have already reported this job once. Only one guarantee claim per job.");
  if (!win.canClaim) throw new ClaimError(`The ${win.days}-day guarantee for this job has ended.`);

  const claim = await prisma.guaranteeClaim.create({
    data: {
      bookingId,
      jobId: booking.jobId,
      customerId: customerUserId,
      providerId: booking.providerId,
      assignedProviderId: booking.providerId,
      note: scrubContactInfo(input.note).slice(0, 600),
      photos: input.photos.slice(0, 3),
      voiceUrl: input.voiceUrl ?? null,
      voiceSeconds: input.voiceSeconds ?? null,
      respondBy: new Date(Date.now() + guaranteeProHours() * 60 * 60 * 1000),
    },
  });
  await notify({
    userId: booking.providerUserId,
    type: "STATUS_UPDATE",
    title: "Guarantee: the problem came back",
    body: `The customer says the problem on "${booking.job.title}" came back. Please accept within ${guaranteeProHours()} hours to fix it with no labour charge.`,
    linkUrl: `/pro/guarantee/${claim.id}`,
    pushData: { guaranteeClaimId: claim.id, bookingId },
  }).catch(() => null);
  return claim;
}

type ProAction = { action: "ACCEPT" } | { action: "DECLINE"; reason?: string } | { action: "PARTS"; partsPKR: number; partsNote?: string } | { action: "DONE" };
type CustomerAction = { action: "PARTS_APPROVE" | "PARTS_DECLINE" | "CONFIRM_FIXED" | "NOT_FIXED" };

export async function proAction(claimId: string, proUser: string, a: ProAction) {
  const claim = await prisma.guaranteeClaim.findUnique({ where: { id: claimId } });
  const me = await prisma.providerProfile.findUnique({ where: { userId: proUser }, select: { id: true } });
  if (!claim || !me || claim.assignedProviderId !== me.id) throw new ClaimError("Claim not found", 404);
  const now = new Date();
  const customerLink = `/bookings/${claim.bookingId}`;

  if (a.action === "ACCEPT") {
    if (claim.status !== "open" || claim.declinedAt) throw new ClaimError("This claim can no longer be accepted.");
    const updated = await prisma.guaranteeClaim.update({ where: { id: claimId }, data: { status: "pro_accepted", acceptedAt: now, escalatedAt: null } });
    await notify({ userId: claim.customerId, type: "STATUS_UPDATE", title: "Guarantee: your pro is coming back", body: "Your pro accepted and will redo the work with no labour charge. The pro will contact you.", linkUrl: customerLink, pushData: { bookingId: claim.bookingId } }).catch(() => null);
    return updated;
  }
  if (a.action === "DECLINE") {
    if (claim.status !== "open" || claim.declinedAt) throw new ClaimError("This claim can no longer be declined.");
    const updated = await prisma.guaranteeClaim.update({ where: { id: claimId }, data: { declinedAt: now, declineReason: a.reason?.slice(0, 300) ?? null, escalatedAt: now } });
    await tellAdmins("Guarantee claim declined", `The pro declined claim ${claimId}. Reassign or reject it.`, claimId);
    await notify({ userId: claim.customerId, type: "STATUS_UPDATE", title: "Guarantee: Servigic is arranging a pro", body: "Your original pro cannot come. Servigic support will arrange another pro.", linkUrl: customerLink, pushData: { bookingId: claim.bookingId } }).catch(() => null);
    return updated;
  }
  if (a.action === "PARTS") {
    if (!["pro_accepted", "reassigned"].includes(claim.status)) throw new ClaimError("Accept the claim first.");
    if (claim.partsStatus === "APPROVED") throw new ClaimError("The parts cost was already approved.");
    const updated = await prisma.guaranteeClaim.update({ where: { id: claimId }, data: { partsPKR: a.partsPKR, partsNote: a.partsNote ? scrubContactInfo(a.partsNote).slice(0, 300) : null, partsStatus: "PENDING" } });
    await notify({ userId: claim.customerId, type: "STATUS_UPDATE", title: "Guarantee: parts cost to approve", body: `The labour is free, but new parts cost PKR ${a.partsPKR.toLocaleString()}. Please approve or decline.`, linkUrl: customerLink, pushData: { bookingId: claim.bookingId } }).catch(() => null);
    return updated;
  }
  // DONE
  if (!["pro_accepted", "reassigned"].includes(claim.status)) throw new ClaimError("Accept the claim first.");
  if (claim.partsStatus === "PENDING") throw new ClaimError("Wait until the customer answers the parts cost.");
  const updated = await prisma.guaranteeClaim.update({ where: { id: claimId }, data: { status: "rework_done", reworkDoneAt: now } });
  await notify({ userId: claim.customerId, type: "STATUS_UPDATE", title: "Guarantee: rework done", body: "Your pro says the problem is fixed. Please confirm, or tell us if it is still not fixed.", linkUrl: customerLink, pushData: { bookingId: claim.bookingId } }).catch(() => null);
  return updated;
}

export async function customerAction(claimId: string, customerUser: string, a: CustomerAction) {
  const claim = await prisma.guaranteeClaim.findUnique({ where: { id: claimId } });
  if (!claim || claim.customerId !== customerUser) throw new ClaimError("Claim not found", 404);
  const now = new Date();
  const pro = await proUserId(claim.assignedProviderId);
  const tellPro = (title: string, body: string) => (pro ? notify({ userId: pro, type: "STATUS_UPDATE", title, body, linkUrl: `/pro/guarantee/${claimId}`, pushData: { guaranteeClaimId: claimId } }).catch(() => null) : null);

  if (a.action === "PARTS_APPROVE" || a.action === "PARTS_DECLINE") {
    if (claim.partsStatus !== "PENDING") throw new ClaimError("There is no parts cost to answer.");
    const partsStatus = a.action === "PARTS_APPROVE" ? "APPROVED" : "DECLINED";
    const updated = await prisma.guaranteeClaim.update({ where: { id: claimId }, data: { partsStatus } });
    await tellPro(partsStatus === "APPROVED" ? "Parts cost approved" : "Parts cost declined", partsStatus === "APPROVED" ? `The customer approved PKR ${claim.partsPKR?.toLocaleString()} for parts (paid to you in cash).` : "The customer declined the parts cost. Fix what you can without new parts, or tell Servigic support.");
    return updated;
  }
  if (claim.status !== "rework_done") throw new ClaimError("The pro has not marked the rework as done yet.");
  if (a.action === "CONFIRM_FIXED") {
    const updated = await prisma.guaranteeClaim.update({ where: { id: claimId }, data: { status: "closed", closedAt: now } });
    await tellPro("Guarantee closed", "The customer confirmed the problem is fixed. Thank you!");
    return updated;
  }
  const updated = await prisma.guaranteeClaim.update({ where: { id: claimId }, data: { escalatedAt: now } });
  await tellAdmins("Guarantee: still not fixed", `The customer says claim ${claimId} is still not fixed after the rework.`, claimId);
  return updated;
}

type AdminAction =
  | { action: "REASSIGN"; providerId: string }
  | { action: "REJECT"; reason: string }
  | { action: "CLOSE" }
  | { action: "RECORD"; payDecision?: (typeof PAY_DECISIONS)[number] | null; payAmountPKR?: number | null; adminNote?: string | null };

export async function adminAction(claimId: string, a: AdminAction) {
  const claim = await prisma.guaranteeClaim.findUnique({ where: { id: claimId } });
  if (!claim) throw new ClaimError("Claim not found", 404);
  const now = new Date();
  const customerLink = `/bookings/${claim.bookingId}`;

  if (a.action === "RECORD") {
    return prisma.guaranteeClaim.update({
      where: { id: claimId },
      data: {
        ...(a.payDecision !== undefined ? { payDecision: a.payDecision } : {}),
        ...(a.payAmountPKR !== undefined ? { payAmountPKR: a.payAmountPKR } : {}),
        ...(a.adminNote !== undefined ? { adminNote: a.adminNote?.slice(0, 1000) ?? null } : {}),
      },
    });
  }
  if (["rejected", "closed"].includes(claim.status)) throw new ClaimError("This claim is already finished.");

  if (a.action === "REASSIGN") {
    const pro = await prisma.providerProfile.findUnique({ where: { id: a.providerId }, select: { id: true, userId: true, isVerified: true } });
    if (!pro || !pro.isVerified) throw new ClaimError("Pick a verified pro.");
    if (pro.id === claim.providerId) throw new ClaimError("That is the original pro. Pick another pro.");
    const updated = await prisma.guaranteeClaim.update({ where: { id: claimId }, data: { status: "reassigned", assignedProviderId: pro.id, reassignedAt: now, escalatedAt: null, partsPKR: null, partsNote: null, partsStatus: null } });
    await notify({ userId: pro.userId, type: "STATUS_UPDATE", title: "Guarantee job assigned to you", body: "Servigic assigned you a guarantee rework (no labour charge to the customer). Open it to see the address.", linkUrl: `/pro/guarantee/${claimId}`, pushData: { guaranteeClaimId: claimId } }).catch(() => null);
    await notify({ userId: claim.customerId, type: "STATUS_UPDATE", title: "Guarantee: a new pro is coming", body: "Servigic assigned another pro to fix the problem with no labour charge. The pro will contact you.", linkUrl: customerLink, pushData: { bookingId: claim.bookingId } }).catch(() => null);
    return updated;
  }
  if (a.action === "REJECT") {
    const updated = await prisma.guaranteeClaim.update({ where: { id: claimId }, data: { status: "rejected", rejectedAt: now, rejectReason: a.reason.slice(0, 300), escalatedAt: null } });
    await notify({ userId: claim.customerId, type: "STATUS_UPDATE", title: "Guarantee claim not accepted", body: `Servigic could not accept your guarantee claim: ${a.reason}`, linkUrl: customerLink, pushData: { bookingId: claim.bookingId } }).catch(() => null);
    return updated;
  }
  return prisma.guaranteeClaim.update({ where: { id: claimId }, data: { status: "closed", closedAt: now, escalatedAt: null } });
}

/** Cron: open claims the pro did not accept before respondBy go to the admin queue (once). */
export async function escalateOverdueClaims(): Promise<number> {
  if (!guaranteeOn()) return 0;
  const overdue = await prisma.guaranteeClaim.findMany({ where: { status: "open", escalatedAt: null, respondBy: { lt: new Date() } }, select: { id: true } });
  for (const c of overdue) {
    const claimed = await prisma.guaranteeClaim.updateMany({ where: { id: c.id, escalatedAt: null }, data: { escalatedAt: new Date() } });
    if (claimed.count === 1) await tellAdmins("Guarantee claim not answered", `The pro did not answer claim ${c.id} in time. Reassign or reject it.`, c.id);
  }
  return overdue.length;
}

/** What the apps show. Photos and the voice note come back as signed links that expire. */
export async function claimView(c: GuaranteeClaim | null) {
  if (!c) return null;
  const [photos, voiceUrl] = await Promise.all([Promise.all(c.photos.map((p) => signedUrl(p).then((u) => u ?? p))), signedUrl(c.voiceUrl)]);
  return {
    id: c.id,
    status: c.status,
    note: c.note,
    photos,
    voiceUrl,
    voiceSeconds: c.voiceSeconds,
    respondBy: c.respondBy.toISOString(),
    needsAdmin: Boolean(c.escalatedAt),
    declined: Boolean(c.declinedAt),
    reassigned: c.assignedProviderId !== c.providerId,
    partsPKR: c.partsPKR,
    partsNote: c.partsNote,
    partsStatus: c.partsStatus,
    rejectReason: c.rejectReason,
    createdAt: c.createdAt.toISOString(),
  };
}
