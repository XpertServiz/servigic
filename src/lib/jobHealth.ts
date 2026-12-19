import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notify";
import { urgentBookingOn, urgentNoOfferMin } from "@/lib/features";

// Customer empty-state: a job with no bids after the configured wait gets one
// in-app + push message with the options (widen the search / edit the job)
// instead of silence (handoff §11.2). Idempotent via Job.noBidsNotifiedAt, so it
// is cheap to call from the existing lazy sweep and from the cron endpoint.
export async function notifyJobsWithoutBids(): Promise<number> {
  const settings = await prisma.siteSettings.findUnique({ where: { id: "singleton" } }).catch(() => null);
  const minutes = settings?.noBidsAfterMin ?? 20;
  const cutoff = new Date(Date.now() - minutes * 60 * 1000);

  const stale = await prisma.job.findMany({
    where: {
      status: "OPEN",
      noBidsNotifiedAt: null,
      createdAt: { lt: cutoff },
      biddingClosesAt: { gt: new Date() },
      bids: { none: {} },
    },
    select: { id: true, title: true, customerId: true },
    take: 50,
  });

  for (const job of stale) {
    // Claim first so two concurrent sweeps can't both notify.
    const claimed = await prisma.job.updateMany({ where: { id: job.id, noBidsNotifiedAt: null }, data: { noBidsNotifiedAt: new Date() } });
    if (claimed.count !== 1) continue;
    await notify({
      userId: job.customerId,
      type: "STATUS_UPDATE",
      title: "Still looking for a pro",
      body: `We are still searching for available pros for "${job.title}". Widen your search area or edit the request to reach more pros. We will tell you as soon as one bids.`,
      linkUrl: `/jobs/${job.id}`,
      pushData: { jobId: job.id, noBids: true },
    }).catch((e) => console.error("[jobHealth] notify failed", e));
  }
  return stale.length;
}

// Urgent job (new "Urgent" booking, or an emergency from an older app) with no offer after URGENT_NO_OFFER_MIN minutes:
// one push to the customer, and Job.urgentNoOfferAt flags it in Admin > Jobs. Claimed first so two sweeps never both send.
export async function notifyUrgentWithoutOffers(): Promise<number> {
  if (!urgentBookingOn()) return 0;
  const cutoff = new Date(Date.now() - urgentNoOfferMin() * 60 * 1000);
  const jobs = await prisma.job.findMany({
    where: {
      status: "OPEN",
      urgentNoOfferAt: null,
      createdAt: { lt: cutoff, gt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      OR: [{ bookingType: "urgent" }, { urgency: "EMERGENCY" }],
      bids: { none: {} },
    },
    select: { id: true, customerId: true },
    take: 50,
  });
  let sent = 0;
  for (const job of jobs) {
    const claimed = await prisma.job.updateMany({ where: { id: job.id, urgentNoOfferAt: null }, data: { urgentNoOfferAt: new Date() } });
    if (claimed.count !== 1) continue;
    sent++;
    await notify({
      userId: job.customerId,
      type: "STATUS_UPDATE",
      title: "Abhi tak koi offer nahi aaya",
      body: "Hum koshish kar rahe hain. Jaise hi koi pro offer bhejega, hum aapko batayenge. (No offers yet - we are still trying.)",
      linkUrl: `/jobs/${job.id}`,
      pushData: { jobId: job.id, noBids: true },
    }).catch((e) => console.error("[urgent] notify failed", e));
  }
  return sent;
}
