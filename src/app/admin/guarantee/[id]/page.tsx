import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { claimView, REJECT_REASONS } from "@/lib/guarantee";
import { ClaimActions } from "./ClaimActions";

export const dynamic = "force-dynamic";

const dt = (d: Date | null | undefined) => (d ? d.toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" }) : "—");

// One guarantee claim: the original job, the customer's report (photos, voice note), the chat, both parties' history and the actions.
export default async function GuaranteeClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const claim = await prisma.guaranteeClaim.findUnique({
    where: { id },
    include: {
      booking: {
        include: {
          job: { include: { category: true } },
          customer: { select: { id: true, name: true, phone: true } },
          messages: { orderBy: { createdAt: "asc" }, take: 200, include: { sender: { select: { name: true, role: true } } } },
        },
      },
    },
  });
  if (!claim) notFound();
  const b = claim.booking;
  const view = await claimView(claim);

  const [original, assigned, customerBookings, customerClaims, customerCancels, proClaims, candidates] = await Promise.all([
    prisma.providerProfile.findUnique({ where: { id: claim.providerId }, include: { user: { select: { name: true, phone: true } } } }),
    prisma.providerProfile.findUnique({ where: { id: claim.assignedProviderId }, include: { user: { select: { name: true, phone: true } } } }),
    prisma.booking.count({ where: { customerId: claim.customerId } }),
    prisma.guaranteeClaim.findMany({ where: { customerId: claim.customerId }, select: { id: true, status: true } }),
    prisma.cancellationEvent.count({ where: { cancelledById: claim.customerId } }),
    prisma.guaranteeClaim.findMany({ where: { providerId: claim.providerId }, select: { id: true, status: true, rejectReason: true } }),
    prisma.providerProfile.findMany({
      where: { isVerified: true, activation: "ACTIVE", trades: { has: b.job.category.trade }, id: { not: claim.providerId }, user: { city: b.job.city } },
      select: { id: true, displayName: true, ratingAvg: true, jobsCompleted: true, user: { select: { name: true, phone: true } } },
      orderBy: { ratingAvg: "desc" },
      take: 40,
    }),
  ]);
  const proLabel = (p: typeof original) => (p ? `${p.displayName || p.user.name} (${p.user.phone ?? "no phone"})` : "—");

  return (
    <div className="max-w-5xl">
      <Link href="/admin/guarantee" className="text-sm text-accent">
        ← Guarantee claims
      </Link>
      <h1 className="mb-1 mt-2 font-display text-3xl font-bold">
        {b.job.category.icon} {b.job.title}
      </h1>
      <p className="mb-6 text-text-muted">
        Status <b>{claim.status.replace("_", " ")}</b>
        {claim.escalatedAt && !["rejected", "closed"].includes(claim.status) && <span className="ml-2 font-bold text-danger">· needs admin since {dt(claim.escalatedAt)}</span>}
        {claim.declinedAt && <span> · pro declined {dt(claim.declinedAt)}{claim.declineReason ? ` ("${claim.declineReason}")` : ""}</span>}
      </p>

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <section className="rounded-[14px] border border-border-subtle bg-bg-elevated p-5 text-sm">
          <h2 className="mb-2 font-bold">Customer&apos;s report</h2>
          <p className="whitespace-pre-wrap">{claim.note || <span className="text-text-muted">(no text)</span>}</p>
          {view?.voiceUrl && <audio controls preload="none" src={view.voiceUrl} className="mt-3 w-full" />}
          <div className="mt-3 flex flex-wrap gap-2">
            {view?.photos.map((p) => (
              <a key={p} href={p} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p} alt="" className="h-28 w-28 rounded-[10px] object-cover" />
              </a>
            ))}
          </div>
          <p className="mt-3 text-xs text-text-muted">
            Reported {dt(claim.createdAt)} · pro had until {dt(claim.respondBy)} to accept
          </p>
          {claim.partsPKR != null && (
            <p className="mt-2">
              Parts: PKR {claim.partsPKR.toLocaleString()} ({claim.partsStatus?.toLowerCase()}) {claim.partsNote ? `- ${claim.partsNote}` : ""}
            </p>
          )}
        </section>

        <section className="rounded-[14px] border border-border-subtle bg-bg-elevated p-5 text-sm">
          <h2 className="mb-2 font-bold">Original job</h2>
          <p>
            {b.job.areaLabel}, {b.job.city} · PKR {b.totalPKR.toLocaleString()} · completed booking
          </p>
          <p className="mt-1 whitespace-pre-wrap text-text-muted">{b.job.description}</p>
          <p className="mt-2">{b.job.exactAddress}</p>
          <p className="mt-2">
            <Link href={`/admin/jobs/${b.jobId}`} className="text-accent">
              Open the job
            </Link>
          </p>
        </section>

        <section className="rounded-[14px] border border-border-subtle bg-bg-elevated p-5 text-sm">
          <h2 className="mb-2 font-bold">Customer history</h2>
          <p>
            {b.customer.name} · {b.customer.phone}
          </p>
          <p className="text-text-muted">
            {customerBookings} bookings · {customerCancels} cancellations · {customerClaims.length} guarantee claim{customerClaims.length === 1 ? "" : "s"} (
            {customerClaims.filter((c) => c.status === "rejected").length} rejected)
          </p>
        </section>

        <section className="rounded-[14px] border border-border-subtle bg-bg-elevated p-5 text-sm">
          <h2 className="mb-2 font-bold">Pro history</h2>
          <p>Original: {proLabel(original)}</p>
          {claim.assignedProviderId !== claim.providerId && <p>Now assigned: {proLabel(assigned)}</p>}
          <p className="text-text-muted">
            {original?.jobsCompleted ?? 0} jobs done · rating {original?.ratingAvg.toFixed(1) ?? "-"} ({original?.ratingCount ?? 0}) · {proClaims.length} guarantee claim
            {proClaims.length === 1 ? "" : "s"} ({proClaims.filter((c) => c.status === "rejected").length} rejected)
          </p>
        </section>
      </div>

      <section className="mb-6 rounded-[14px] border border-border-subtle bg-bg-elevated p-5 text-sm">
        <h2 className="mb-2 font-bold">Chat ({b.messages.length})</h2>
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {b.messages.map((m) => (
            <p key={m.id}>
              <span className="text-text-muted">
                {dt(m.createdAt)} · {m.sender.name} ({m.sender.role.toLowerCase()}):
              </span>{" "}
              {m.body}
            </p>
          ))}
          {b.messages.length === 0 && <p className="text-text-muted">No messages.</p>}
        </div>
      </section>

      <ClaimActions
        id={claim.id}
        finished={["rejected", "closed"].includes(claim.status)}
        rejectReasons={REJECT_REASONS}
        candidates={candidates.map((p) => ({ id: p.id, label: `${p.displayName || p.user.name} · ${p.ratingAvg.toFixed(1)}★ · ${p.jobsCompleted} jobs · ${p.user.phone ?? ""}` }))}
        record={{ payDecision: claim.payDecision, payAmountPKR: claim.payAmountPKR, adminNote: claim.adminNote }}
        rejectReason={claim.rejectReason}
      />
    </div>
  );
}
