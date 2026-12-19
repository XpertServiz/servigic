import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CLAIM_STATUSES } from "@/lib/guarantee";
import { guaranteeDays, guaranteeOn, guaranteeProHours } from "@/lib/features";

export const dynamic = "force-dynamic";

const BADGE: Record<string, string> = {
  open: "border-accent/40 bg-accent/10 text-accent",
  pro_accepted: "border-secondary/40 bg-secondary/10 text-secondary",
  reassigned: "border-secondary/40 bg-secondary/10 text-secondary",
  rework_done: "border-secondary/40 bg-secondary/10 text-secondary",
  rejected: "border-danger/40 bg-danger/10 text-danger",
  closed: "border-border-subtle text-text-muted",
};

// Servigic Guarantee queue: claims that need an admin (declined, not answered in time, or "still not fixed") first.
export default async function GuaranteeQueuePage({ searchParams }: { searchParams: Promise<{ status?: string; admin?: string }> }) {
  const sp = await searchParams;
  const where: Prisma.GuaranteeClaimWhereInput = {
    ...(sp.status && (CLAIM_STATUSES as readonly string[]).includes(sp.status) ? { status: sp.status } : {}),
    ...(sp.admin === "1" ? { escalatedAt: { not: null }, status: { notIn: ["rejected", "closed"] } } : {}),
  };
  const [claims, perPro] = await Promise.all([
    prisma.guaranteeClaim.findMany({
      where,
      orderBy: [{ escalatedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 200,
      include: { booking: { select: { totalPKR: true, job: { select: { title: true, city: true, areaLabel: true } }, customer: { select: { name: true } } } } },
    }),
    prisma.guaranteeClaim.groupBy({ by: ["providerId"], _count: { _all: true }, orderBy: { _count: { providerId: "desc" } }, take: 10 }),
  ]);
  const proIds = [...new Set([...claims.flatMap((c) => [c.providerId, c.assignedProviderId]), ...perPro.map((p) => p.providerId)])];
  const pros = await prisma.providerProfile.findMany({ where: { id: { in: proIds } }, select: { id: true, displayName: true, jobsCompleted: true, user: { select: { name: true } } } });
  const proName = (id: string) => {
    const p = pros.find((x) => x.id === id);
    return p ? p.displayName || p.user.name : "—";
  };
  const chip = (active: boolean) => `rounded-full border px-3 py-1 text-xs font-bold ${active ? "border-accent bg-accent/15 text-accent" : "border-border-subtle text-text-muted"}`;

  return (
    <div>
      <h1 className="mb-1 font-display text-3xl font-bold">Guarantee claims</h1>
      <p className="mb-2 max-w-3xl text-text-muted">
        Customers report &ldquo;the problem came back&rdquo; within {guaranteeDays()} days of a completed job (one claim per job). The same pro must accept within {guaranteeProHours()} hours
        and redo the work with no labour charge; declined or unanswered claims land here to reassign or reject. Parts are not free: the pro adds a parts cost the customer approves.
      </p>
      {!guaranteeOn() && <p className="mb-4 rounded-[10px] border border-danger/30 bg-danger/10 p-3 text-sm text-danger">FEATURE_GUARANTEE is off: customers cannot make new claims.</p>}

      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="/admin/guarantee" className={chip(!sp.status && sp.admin !== "1")}>All</Link>
        <Link href="/admin/guarantee?admin=1" className={chip(sp.admin === "1")}>Needs admin</Link>
        {CLAIM_STATUSES.map((s) => (
          <Link key={s} href={`/admin/guarantee?status=${s}`} className={chip(sp.status === s)}>
            {s.replace("_", " ")}
          </Link>
        ))}
      </div>

      <div className="overflow-x-auto rounded-[14px] border border-border-subtle">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-bg-elevated text-left text-xs uppercase tracking-wide text-text-muted">
            <tr>
              <th className="p-3">Job</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Pro (original → now)</th>
              <th className="p-3">Status</th>
              <th className="p-3">Reported</th>
            </tr>
          </thead>
          <tbody>
            {claims.map((c) => (
              <tr key={c.id} className="border-t border-border-subtle">
                <td className="p-3">
                  <Link href={`/admin/guarantee/${c.id}`} className="font-semibold hover:text-accent">
                    {c.booking.job.title}
                  </Link>
                  <div className="text-xs text-text-muted">
                    {c.booking.job.areaLabel}, {c.booking.job.city} · PKR {c.booking.totalPKR.toLocaleString()}
                  </div>
                </td>
                <td className="p-3 text-text-muted">{c.booking.customer.name}</td>
                <td className="p-3 text-text-muted">
                  {proName(c.providerId)}
                  {c.assignedProviderId !== c.providerId && <> → {proName(c.assignedProviderId)}</>}
                </td>
                <td className="p-3">
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${BADGE[c.status] ?? ""}`}>{c.status.replace("_", " ")}</span>
                  {c.escalatedAt && !["rejected", "closed"].includes(c.status) && <span className="ml-2 rounded-full border border-danger/40 bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger">NEEDS ADMIN</span>}
                </td>
                <td className="p-3 text-xs text-text-muted">{c.createdAt.toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" })}</td>
              </tr>
            ))}
            {claims.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-text-muted">
                  No claims.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <h2 className="mb-2 mt-10 font-display text-xl font-bold">Claims per pro (admin only)</h2>
      <p className="mb-3 text-sm text-text-muted">Not shown to customers.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {perPro.map((p) => {
          const pro = pros.find((x) => x.id === p.providerId);
          return (
            <div key={p.providerId} className="flex justify-between rounded-[10px] border border-border-subtle p-3 text-sm">
              <span>{proName(p.providerId)}</span>
              <span className="text-text-muted">
                {p._count._all} claim{p._count._all === 1 ? "" : "s"} / {pro?.jobsCompleted ?? 0} jobs
              </span>
            </div>
          );
        })}
        {perPro.length === 0 && <p className="text-sm text-text-muted">No claims yet.</p>}
      </div>
    </div>
  );
}
