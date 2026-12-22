import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { haversineKm } from "@/lib/geo";
import { ConciergeClient, type ConciergeJob } from "./ConciergeClient";
import type { Prisma } from "@prisma/client";
import { SLOT_LABELS, slotDayLabel } from "@/lib/dispatch";

const SOURCES = ["app", "website", "whatsapp", "admin"] as const;
const isUrgent = (j: { bookingType: string | null; urgency: string }) => j.bookingType === "urgent" || j.urgency === "EMERGENCY";

const STATUS_COLORS: Record<string, string> = {
  OPEN: "text-accent border-accent/30 bg-accent/10",
  BOOKED: "text-secondary border-secondary/30 bg-secondary/10",
  IN_PROGRESS: "text-secondary border-secondary/30 bg-secondary/10",
  COMPLETED: "text-text-muted border-border-subtle",
  EXPIRED: "text-danger border-danger/30 bg-danger/10",
  CANCELLED: "text-danger border-danger/30 bg-danger/10",
  DISPUTED: "text-danger border-danger/30 bg-danger/10",
};

// Concierge matching (handoff section 11.2): open jobs nobody has bid on yet, oldest first, with the
// verified active pros who could take them, so an admin can hand a job to a pro by phone/alert.
async function getUnmatched(): Promise<ConciergeJob[]> {
  const open = await prisma.job.findMany({
    where: { status: "OPEN", biddingClosesAt: { gt: new Date() }, bids: { none: {} } },
    orderBy: { createdAt: "asc" },
    take: 30,
    include: { category: true, customer: { select: { name: true, phone: true } }, _count: { select: { dispatchAlerts: true } } },
  });
  return Promise.all(
    open.map(async (j) => {
      const pros = await prisma.providerProfile.findMany({
        where: { isVerified: true, activation: "ACTIVE", trades: { has: j.category.trade }, user: { city: j.city } },
        include: { user: { select: { name: true, phone: true } } },
        take: 30,
      });
      const candidates = pros
        .map((p) => ({
          id: p.id,
          name: p.displayName || p.user.name,
          phone: p.user.phone,
          online: p.isOnline,
          distanceKm: p.baseLat != null && p.baseLng != null ? haversineKm(j.lat, j.lng, p.baseLat, p.baseLng) : null,
        }))
        .sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9))
        .slice(0, 8);
      return {
        id: j.id,
        title: j.title,
        icon: j.category.icon,
        city: j.city,
        areaLabel: j.areaLabel,
        ageMin: Math.round((Date.now() - j.createdAt.getTime()) / 60000),
        notified: j._count.dispatchAlerts,
        customerName: j.customer.name,
        customerPhone: j.customer.phone,
        candidates,
      };
    }),
  );
}

export const dynamic = "force-dynamic";

export default async function AdminJobsPage({ searchParams }: { searchParams: Promise<{ type?: string; source?: string; sort?: string }> }) {
  const sp = await searchParams;
  const unmatched = await getUnmatched();
  const where: Prisma.JobWhereInput = {
    ...(sp.type === "urgent" ? { OR: [{ bookingType: "urgent" }, { urgency: "EMERGENCY" }] } : sp.type === "normal" ? { NOT: { OR: [{ bookingType: "urgent" }, { urgency: "EMERGENCY" }] } } : {}),
    ...(sp.source === "unknown" ? { source: null } : sp.source && (SOURCES as readonly string[]).includes(sp.source) ? { source: sp.source } : {}),
  };
  const [rows, sourceCounts] = await Promise.all([
    prisma.job.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { category: true, customer: { select: { name: true, city: true } }, _count: { select: { bids: true } } },
    }),
    prisma.job.groupBy({ by: ["source"], _count: { _all: true } }),
  ]);
  // "Urgent first": urgent jobs on top, newest first inside each group.
  const jobs = sp.sort === "urgent" ? [...rows].sort((a, b) => Number(isUrgent(b)) - Number(isUrgent(a))) : rows;
  const count = (src: string | null) => sourceCounts.find((c) => c.source === src)?._count._all ?? 0;
  const link = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]).toString();
    return `/admin/jobs${q ? `?${q}` : ""}`;
  };
  const chip = (active: boolean) => `rounded-full border px-3 py-1 text-xs font-bold ${active ? "border-accent bg-accent/15 text-accent" : "border-border-subtle text-text-muted hover:text-text"}`;

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold">Jobs</h1>
        <Link href="/admin/jobs/new" className="rounded-[10px] bg-accent px-5 py-2.5 text-sm font-bold text-accent-foreground">
          + Post a job for a customer
        </Link>
      </div>
      <p className="mb-8 text-text-muted">Unmatched open jobs first (concierge matching), then every job on the platform.</p>

      <h2 className="mb-3 font-display text-xl font-bold">Unmatched open jobs</h2>
      <div className="mb-10">
        <ConciergeClient jobs={unmatched} />
      </div>

      <h2 className="mb-3 font-display text-xl font-bold">All jobs</h2>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-text-muted">Where jobs come from:</span>
        {SOURCES.map((src) => (
          <Link key={src} href={link({ source: sp.source === src ? undefined : src })} className={chip(sp.source === src)}>
            {src} · {count(src)}
          </Link>
        ))}
        <Link href={link({ source: sp.source === "unknown" ? undefined : "unknown" })} className={chip(sp.source === "unknown")}>
          before tracking · {count(null)}
        </Link>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-text-muted">Type:</span>
        <Link href={link({ type: undefined })} className={chip(!sp.type)}>All</Link>
        <Link href={link({ type: "urgent" })} className={chip(sp.type === "urgent")}>🚨 Urgent</Link>
        <Link href={link({ type: "normal" })} className={chip(sp.type === "normal")}>Normal</Link>
        <Link href={link({ sort: sp.sort === "urgent" ? undefined : "urgent" })} className={chip(sp.sort === "urgent")}>Urgent first</Link>
      </div>

      <div className="overflow-x-auto rounded-[14px] border border-border-subtle">
        <table className="w-full min-w-[800px] text-sm">
          <thead className="bg-bg-elevated text-left text-xs uppercase tracking-wide text-text-muted">
            <tr>
              <th className="p-4">Job</th>
              <th className="p-4">Customer</th>
              <th className="p-4">City</th>
              <th className="p-4">When</th>
              <th className="p-4">Source</th>
              <th className="p-4">Bids</th>
              <th className="p-4">Status</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id} className="border-t border-border-subtle">
                <td className="p-4">
                  <Link href={`/admin/jobs/${j.id}`} className="hover:text-accent">
                    <span className="mr-2">{j.category.icon}</span>
                    {j.title}
                  </Link>
                  {j.postedByAdminId && <span className="ml-2 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] font-bold text-accent">ADMIN</span>}
                  {j.voiceNoteUrl && <span className="ml-2 text-xs" title="Has a voice note">🎙️</span>}
                  {j.voiceNoteRemovedAt && <span className="ml-2 rounded-full border border-danger/40 bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger">VOICE REPORTED</span>}
                  {j.urgentNoOfferAt && j._count.bids === 0 && <span className="ml-2 rounded-full border border-danger/40 bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger">NO OFFER YET</span>}
                </td>
                <td className="p-4 text-text-muted">{j.customer.name}</td>
                <td className="p-4 text-text-muted">{j.city}</td>
                <td className="p-4">
                  {isUrgent(j) ? (
                    <span className="rounded-full border border-danger/40 bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger">URGENT</span>
                  ) : j.preferredDate && j.preferredSlot ? (
                    <span className="text-xs text-text-muted">{slotDayLabel(j.preferredDate)} · {SLOT_LABELS[j.preferredSlot] ?? j.preferredSlot}</span>
                  ) : (
                    <span className="text-xs text-text-muted">{j.urgency === "SCHEDULED" && j.scheduledAt ? j.scheduledAt.toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" }) : j.urgency.toLowerCase()}</span>
                  )}
                </td>
                <td className="p-4 text-xs text-text-muted">{j.source ?? "—"}</td>
                <td className="p-4 text-text-muted">{j._count.bids}</td>
                <td className="p-4">
                  <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${STATUS_COLORS[j.status]}`}>
                    {j.status.replace("_", " ")}
                  </span>
                </td>
              </tr>
            ))}
            {jobs.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-text-muted">
                  No jobs yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
