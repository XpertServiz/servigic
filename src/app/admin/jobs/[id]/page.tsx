import { plural } from "@/lib/plural";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ConfirmBidButton } from "./ConfirmBidButton";
import { VoiceNoteControl } from "./VoiceNoteControl";
import { jobExtras } from "@/lib/jobView";
import { SLOT_LABELS, slotDayLabel } from "@/lib/dispatch";
import { whatsappDigits } from "@/lib/phone";

export const dynamic = "force-dynamic";

export default async function AdminJobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await prisma.job.findUnique({
    where: { id },
    include: {
      category: true,
      customer: { select: { name: true, phone: true, managedByAdmin: true } },
      bids: {
        orderBy: { pricePKR: "asc" },
        include: { provider: { select: { displayName: true, ratingAvg: true, ratingCount: true, jobsCompleted: true, isVerified: true, policeVerifiedAt: true } }, user: { select: { name: true, phone: true } } },
      },
      booking: { select: { id: true, status: true, totalPKR: true, confirmedByAdminId: true } },
      _count: { select: { dispatchAlerts: true } },
    },
  });
  if (!job) notFound();

  const adminPosted = Boolean(job.postedByAdminId);
  const extras = await jobExtras(job, { admin: true });
  const removedForCustomer = extras.voiceRemoved ? await prisma.job.count({ where: { customerId: job.customerId, voiceNoteRemovedAt: { not: null } } }) : 0;
  const settings = await prisma.siteSettings.findUnique({ where: { id: "singleton" }, select: { storeUrlCustomer: true } });
  const site = (process.env.NEXT_PUBLIC_APP_URL || "https://www.servigic.com").replace(/\/$/, "");
  // "Send the customer the app link": opens WhatsApp to the customer with the install + track message (no WhatsApp API).
  const customerWa = whatsappDigits(job.customer.phone);
  const trackText = `Assalam o Alaikum ${job.customer.name}, aapki request Servigic par post ho gayi hai. Servigic app install karein aur isi number (${job.customer.phone}) se login karein - pros ke offers wahan nazar aayenge: ${settings?.storeUrlCustomer || site}\nWebsite par dekhein: ${site}/jobs/${job.id}`;
  const canConfirm = adminPosted && job.status === "OPEN";

  return (
    <div className="max-w-4xl">
      <Link href="/admin/jobs" className="text-sm text-accent">
        ← Jobs
      </Link>
      <h1 className="mb-1 mt-2 font-display text-3xl font-bold">
        <span className="mr-2">{job.category.icon}</span>
        {job.title}
      </h1>
      <p className="mb-6 text-text-muted">
        {job.areaLabel}, {job.city} · {job.status.replace("_", " ")} · {plural(job._count.dispatchAlerts, "pro")} alerted
        {adminPosted && <span className="ml-2 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-xs font-bold text-accent">Posted by admin</span>}
      </p>

      <div className="mb-8 grid gap-4 rounded-[14px] border border-border-subtle bg-bg-elevated p-5 text-sm sm:grid-cols-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-text-muted">Customer</div>
          <div className="font-bold">{job.customer.name}</div>
          <a href={`tel:${job.customer.phone}`} className="text-accent">
            {job.customer.phone}
          </a>
          {job.customer.managedByAdmin && <div className="mt-1 text-xs text-text-muted">No app account yet - linked automatically when they register with this number.</div>}
        </div>
        <div>
          <div className="text-xs uppercase tracking-wide text-text-muted">When</div>
          <div className="font-bold">
            {extras.bookingType === "urgent" ? (
              <span className="text-danger">🚨 URGENT - as soon as possible</span>
            ) : job.preferredDate && job.preferredSlot ? (
              `${slotDayLabel(job.preferredDate)} · ${SLOT_LABELS[job.preferredSlot] ?? job.preferredSlot}`
            ) : job.urgency === "SCHEDULED" && job.scheduledAt ? (
              job.scheduledAt.toLocaleString("en-GB", { timeZone: "Asia/Karachi" })
            ) : job.urgency === "EMERGENCY" ? (
              "Emergency"
            ) : (
              "Today"
            )}
          </div>
          {extras.urgentNoOffer && job.bids.length === 0 && <div className="text-xs font-bold text-danger">No offer within the urgent time limit</div>}
          <div className="text-xs text-text-muted">Source: {job.source ?? "not recorded"}</div>
          {job.budgetPKR != null && <div className="text-text-muted">Budget: PKR {job.budgetPKR.toLocaleString()}</div>}
        </div>
        <div className="sm:col-span-2">
          <div className="text-xs uppercase tracking-wide text-text-muted">Address</div>
          <div>{job.exactAddress}</div>
        </div>
        <div className="sm:col-span-2">
          <div className="text-xs uppercase tracking-wide text-text-muted">Description</div>
          <div className="whitespace-pre-wrap">{job.description || <span className="text-text-muted">(no text - see the voice note / photos)</span>}</div>
        </div>
        {extras.voiceNote && (
          <div className="sm:col-span-2">
            <div className="text-xs uppercase tracking-wide text-text-muted">Voice note{extras.voiceNote.seconds ? ` (${extras.voiceNote.seconds} s)` : ""}</div>
            {extras.voiceRemoved && (
              <div className="mt-1 text-xs font-bold text-danger">
                Hidden from pros and the customer ({job.voiceNoteReportedBy?.startsWith("admin:") ? "by an admin" : "reported by a pro: phone number / address"}).
                {removedForCustomer > 1 && ` This customer has had ${removedForCustomer} voice notes removed.`}
              </div>
            )}
            {/* preload="none": nothing is downloaded until the admin presses play. The link expires after an hour. */}
            <audio controls preload="none" src={extras.voiceNote.url} className="mt-1 w-full max-w-md" />
            <VoiceNoteControl jobId={job.id} removed={extras.voiceRemoved} />
          </div>
        )}
        {job.photos.length > 0 && (
          <div className="sm:col-span-2 flex flex-wrap gap-2">
            {job.photos.map((p) => (
              <a key={p} href={p} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p} alt="" className="h-24 w-24 rounded-[10px] object-cover" />
              </a>
            ))}
          </div>
        )}
        {adminPosted && customerWa && (
          <div className="sm:col-span-2">
            <a href={`https://wa.me/${customerWa}?text=${encodeURIComponent(trackText)}`} target="_blank" rel="noreferrer" className="inline-block rounded-[10px] border border-secondary/40 bg-secondary/10 px-4 py-2 text-sm font-bold text-secondary">
              Send the customer the app / tracking link on WhatsApp
            </a>
          </div>
        )}
      </div>

      {job.booking && (
        <div className="mb-8 rounded-[14px] border border-secondary/30 bg-secondary/10 p-4 text-sm">
          Booked - PKR {job.booking.totalPKR.toLocaleString()} · {job.booking.status.replace("_", " ")}
          {job.booking.confirmedByAdminId && " · confirmed by an admin on the customer's behalf"}
        </div>
      )}

      <h2 className="mb-3 font-display text-xl font-bold">Bids ({job.bids.length})</h2>
      {!adminPosted && job.bids.length > 0 && (
        <p className="mb-3 text-sm text-text-muted">The customer posted this job themselves, so only they can confirm a bid.</p>
      )}
      <div className="flex flex-col gap-3">
        {job.bids.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border-subtle bg-bg-elevated p-4">
            <div>
              <div className="font-bold">
                {b.provider.displayName || b.user.name} {b.provider.isVerified && <span className="text-xs text-secondary">verified</span>}{" "}
                {b.provider.policeVerifiedAt && <span className="text-xs text-secondary">· police verified</span>}
                {b.urgentChargeIncluded && <span className="ml-1 rounded-full border border-danger/30 px-2 text-[10px] font-bold text-danger">urgent charge included</span>}
              </div>
              <div className="text-xs text-text-muted">
                {b.provider.ratingCount > 0 ? `${b.provider.ratingAvg.toFixed(1)} stars (${b.provider.ratingCount})` : "No ratings yet"} · {b.provider.jobsCompleted} jobs done ·{" "}
                <a href={`tel:${b.user.phone}`} className="text-accent">
                  {b.user.phone}
                </a>
              </div>
              {b.message && <div className="mt-1 text-sm text-text-muted">&ldquo;{b.message}&rdquo;</div>}
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-lg font-bold">PKR {b.pricePKR.toLocaleString()}</div>
                <div className="text-xs text-text-muted">
                  ETA {b.etaMinutes} min · {b.status}
                </div>
              </div>
              {canConfirm && b.status === "PENDING" && <ConfirmBidButton jobId={job.id} bidId={b.id} customerName={job.customer.name} />}
            </div>
          </div>
        ))}
        {job.bids.length === 0 && <p className="rounded-[14px] border border-border-subtle p-6 text-center text-sm text-text-muted">No bids yet.</p>}
      </div>
    </div>
  );
}
