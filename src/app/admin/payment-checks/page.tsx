import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { agreedCash } from "@/lib/paymentCheck";
import { ResolveForm } from "./ResolveForm";

export const dynamic = "force-dynamic";

// Honest payment check: jobs where the customer's and the pro's amounts (or either of them and the agreed price) differ.
export default async function PaymentChecksPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const resolved = show === "resolved";
  const rows = await prisma.booking.findMany({
    where: { paymentCheck: resolved ? "RESOLVED" : "REVIEW" },
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: {
      job: { select: { title: true, areaLabel: true, city: true, photos: true, category: { select: { name: true } } } },
      customer: { select: { name: true, phone: true } },
      providerUser: { select: { name: true, phone: true } },
      messages: { orderBy: { createdAt: "asc" }, take: 40, select: { senderId: true, body: true, createdAt: true, scrubHit: true } },
    },
  });
  const t = (d: Date | null) => (d ? d.toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" }) : "");
  return (
    <div>
      <h1 className="mb-1 font-display text-3xl font-bold">Payment checks</h1>
      <p className="mb-4 max-w-3xl text-text-muted">
        After a job is done the customer says how much he paid and the pro says how much he received (each without seeing the other). When they differ from each other or from the agreed price, the job is listed here. The commission was charged on the agreed price; deciding a different amount corrects it once.
      </p>
      <div className="mb-4 flex gap-2 text-xs font-semibold">
        <Link href="/admin/payment-checks" className={`rounded-full border px-3 py-1 ${!resolved ? "border-accent text-accent" : "border-border-subtle text-text-muted"}`}>To review</Link>
        <Link href="/admin/payment-checks?show=resolved" className={`rounded-full border px-3 py-1 ${resolved ? "border-accent text-accent" : "border-border-subtle text-text-muted"}`}>Decided</Link>
      </div>
      {rows.length === 0 && <p className="text-sm text-text-muted">{resolved ? "Nothing decided yet." : "Nothing to review."}</p>}
      <div className="flex flex-col gap-4">
        {rows.map((b) => {
          const agreed = agreedCash(b);
          return (
            <div key={b.id} className="rounded-[14px] border border-border-subtle bg-bg-elevated p-4 text-sm">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <Link href={`/admin/jobs/${b.jobId}`} className="font-bold hover:underline">{b.job.title}</Link>
                  <span className="text-text-muted"> · {b.job.category.name} · {b.job.areaLabel}, {b.job.city}</span>
                </div>
                <span className="text-xs text-text-muted">Booking {b.id.slice(0, 8)}</span>
              </div>
              <div className="grid gap-3 md:grid-cols-4">
                <div><div className="text-xs uppercase text-text-muted">Agreed (cash)</div><div className="text-lg font-bold">PKR {agreed.toLocaleString()}</div><div className="text-xs text-text-muted">Commission charged PKR {b.commissionPKR.toLocaleString()}</div></div>
                <div><div className="text-xs uppercase text-text-muted">Customer paid · {b.customer.name}</div><div className={`text-lg font-bold ${b.customerPaidPKR != null && b.customerPaidPKR !== agreed ? "text-danger" : ""}`}>{b.customerPaidPKR != null ? `PKR ${b.customerPaidPKR.toLocaleString()}` : "—"}</div>{b.customerPaidReason && <div className="text-xs">“{b.customerPaidReason}”</div>}<div className="text-xs text-text-muted">{t(b.customerPaidAt)}</div></div>
                <div><div className="text-xs uppercase text-text-muted">Pro received · {b.providerUser.name}</div><div className={`text-lg font-bold ${b.proReceivedPKR != null && b.proReceivedPKR !== agreed ? "text-danger" : ""}`}>{b.proReceivedPKR != null ? `PKR ${b.proReceivedPKR.toLocaleString()}` : "—"}</div>{b.proReceivedReason && <div className="text-xs">“{b.proReceivedReason}”</div>}<div className="text-xs text-text-muted">{t(b.proReceivedAt)}</div></div>
                <div>
                  {resolved ? (
                    <div><div className="text-xs uppercase text-text-muted">Decided</div><div className="text-lg font-bold">PKR {(b.paymentDecidedPKR ?? 0).toLocaleString()}</div><div className="text-xs">Commission correction: PKR {(b.commissionCorrectionPKR ?? 0).toLocaleString()}</div>{b.paymentDecisionNote && <div className="text-xs">“{b.paymentDecisionNote}”</div>}<div className="text-xs text-text-muted">{t(b.paymentDecidedAt)}</div></div>
                  ) : (
                    <ResolveForm id={b.id} agreed={agreed} customer={b.customerPaidPKR} pro={b.proReceivedPKR} />
                  )}
                </div>
              </div>
              {(b.job.photos.length > 0 || b.completionPhotoUrl) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {[...b.job.photos, ...(b.completionPhotoUrl ? [b.completionPhotoUrl] : [])].map((u) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="h-16 w-16 rounded-[8px] object-cover" /></a>
                  ))}
                </div>
              )}
              {b.messages.length > 0 && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-semibold text-accent">Chat ({b.messages.length})</summary>
                  <div className="mt-2 flex max-h-64 flex-col gap-1 overflow-y-auto text-xs">
                    {b.messages.map((m, i) => (
                      <div key={i}><span className="font-semibold">{m.senderId === b.customerId ? "Customer" : m.senderId === b.providerUserId ? "Pro" : "Support"}:</span> {m.body} <span className="text-text-muted">{t(m.createdAt)}</span></div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
