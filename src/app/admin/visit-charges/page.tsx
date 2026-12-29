import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { REFUSAL_FLAG_RATE, REFUSAL_MIN_ASKS, refusalStats, VISIT_STATUSES } from "@/lib/visitCharge";
import { CategoryVisitMaxForm, VisitLimitsForm, VisitStatusControl } from "./VisitChargeControls";

const REASON: Record<string, string> = {
  TOO_EXPENSIVE: "Too expensive",
  COMPARE: "Wants to compare",
  NOT_NOW: "Not needed now",
  FAIR_PRICE_REFUSED: "Fair price refused",
  JOB_BIGGER: "Job bigger than expected",
  OTHER: "Other",
};

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  ASKED: "Waiting for customer",
  WAIVED: "Waived (price accepted)",
  OWED: "Refused - charge owed",
  PRO_MARKED: "Pro says paid",
  PAID: "Paid in cash",
  DISPUTED: "Disputed",
  FREE: "Refused - free visit",
};
const TONE: Record<string, string> = { PAID: "text-secondary", WAIVED: "text-secondary", DISPUTED: "text-danger", OWED: "text-accent", PRO_MARKED: "text-accent", ASKED: "text-text-muted", FREE: "text-text-muted" };

export default async function VisitChargesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const filter = status && (VISIT_STATUSES as readonly string[]).includes(status) ? status : undefined;
  const [markets, rows, proStats, categories, customerStats] = await Promise.all([
    prisma.market.findMany({ orderBy: [{ countryCode: "asc" }, { name: "asc" }], select: { id: true, name: true, countryCode: true, currency: true, visitChargeMin: true, visitChargeMax: true } }),
    prisma.visitCharge.findMany({
      where: filter ? { status: filter } : {},
      orderBy: { askedAt: "desc" },
      take: 300,
      include: { booking: { select: { priceAfterVisit: true, job: { select: { title: true, areaLabel: true, category: { select: { name: true } } } }, customer: { select: { name: true, phone: true } }, providerUser: { select: { name: true, phone: true } } } } },
    }),
    refusalStats(),
    prisma.serviceCategory.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, icon: true, visitChargeMaxPKR: true } }),
    refusalStats(undefined, "customerId"),
  ]);
  // Customers who refuse most prices asked at the home (they may book only to get a free look, or to avoid paying).
  const flaggedCustomers = [...customerStats.entries()].filter(([, s]) => s.flagged).sort((a, b) => b[1].rate - a[1].rate);
  const customerNames = new Map(
    (await prisma.user.findMany({ where: { id: { in: flaggedCustomers.map(([id]) => id) } }, select: { id: true, name: true, phone: true } })).map((u) => [u.id, `${u.name}, ${u.phone}`]),
  );

  // Per pro: how often a price was asked at the home, and how often the customer refused (possible abuse when high).
  const proNames = new Map(
    (await prisma.providerProfile.findMany({ where: { id: { in: [...proStats.keys()] } }, select: { id: true, serialNumber: true, user: { select: { name: true, phone: true } } } })).map((p) => [p.id, `${p.user.name}, ${p.user.phone} (Pro #${p.serialNumber})`]),
  );
  const flagged = [...proStats.entries()].filter(([, s]) => s.flagged).sort((a, b) => b[1].rate - a[1].rate);

  return (
    <div>
      <h1 className="mb-1 font-display text-3xl font-bold">Visit charges</h1>
      <p className="mb-6 max-w-3xl text-text-muted">
        A pro names a visit charge in each bid (0 = free visit). If at the home he asks more than his bid, the customer accepts (the visit charge is waived) or refuses (the job ends and the customer pays only the visit charge, in cash to the pro, who keeps all of it). Servigic receives none of this money, so it creates no accounting entries; these are records only.
      </p>

      <h2 className="mb-2 text-lg font-bold">Limits per market</h2>
      <p className="mb-3 text-sm text-text-muted">The range a pro may enter, in the market&apos;s own currency. Max 0 = no visit charges there (the field is hidden in the Pro app).</p>
      <VisitLimitsForm markets={markets} />

      <h2 className="mb-2 text-lg font-bold">Highest visit charge per service</h2>
      <p className="mb-3 text-sm text-text-muted">Optional. Blank = only the market&apos;s highest applies. When both are set, the lower one is used (also by Pro app 49 and older, which show the range the server sends).</p>
      <CategoryVisitMaxForm categories={categories} />

      {flagged.length > 0 && (
        <div className="mb-8 rounded-[14px] border border-danger/40 bg-danger/5 p-4">
          <h2 className="mb-2 text-base font-bold text-danger">Pros to check</h2>
          <p className="mb-2 text-sm text-text-muted">Customers refused {Math.round(REFUSAL_FLAG_RATE * 100)}% or more of the prices these pros asked at the home ({REFUSAL_MIN_ASKS} or more asks). They may be asking too much on purpose to collect visit charges.</p>
          <ul className="text-sm">
            {flagged.map(([id, s]) => (
              <li key={id}>
                <span className="font-semibold">{proNames.get(id) ?? id}</span>: refused {s.refused} of {s.asks} ({Math.round(s.rate * 100)}%)
              </li>
            ))}
          </ul>
        </div>
      )}

      {flaggedCustomers.length > 0 && (
        <div className="mb-8 rounded-[14px] border border-danger/40 bg-danger/5 p-4">
          <h2 className="mb-2 text-base font-bold text-danger">Customers to check</h2>
          <p className="mb-2 text-sm text-text-muted">These customers refused {Math.round(REFUSAL_FLAG_RATE * 100)}% or more of the prices pros asked at their home ({REFUSAL_MIN_ASKS} or more asks). They may book to get a free look or advice and then refuse.</p>
          <ul className="text-sm">
            {flaggedCustomers.map(([id, s]) => (
              <li key={id}>
                <span className="font-semibold">{customerNames.get(id) ?? id}</span>: refused {s.refused} of {s.asks} ({Math.round(s.rate * 100)}%)
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mb-6 text-xs text-text-muted">Admins get an alert (in the app and by email) the moment a pro or a customer reaches this line.</p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-3 text-lg font-bold">Records</h2>
        <Link href="/admin/visit-charges" className={`rounded-full border px-3 py-1 text-xs font-semibold ${!filter ? "border-accent text-accent" : "border-border-subtle text-text-muted"}`}>All</Link>
        {VISIT_STATUSES.map((s) => (
          <Link key={s} href={`/admin/visit-charges?status=${s}`} className={`rounded-full border px-3 py-1 text-xs font-semibold ${filter === s ? "border-accent text-accent" : "border-border-subtle text-text-muted"}`}>
            {LABEL[s]}
          </Link>
        ))}
        <a href={`/api/admin/visit-charges?format=csv${filter ? `&status=${filter}` : ""}`} className="ml-auto rounded-[10px] border border-border-subtle px-3 py-1.5 text-xs font-bold">⬇ Export CSV</a>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-text-muted">No visit charge records yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-[12px] border border-border-subtle">
          <table className="w-full text-sm">
            <thead className="bg-bg-elevated-2 text-left text-xs uppercase text-text-muted">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Pro</th>
                <th className="p-3">Service / area</th>
                <th className="p-3">Bid → asked</th>
                <th className="p-3">Visit charge</th>
                <th className="p-3">Result</th>
                <th className="p-3">Reasons</th>
                <th className="p-3">Admin</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border-subtle align-top">
                  <td className="p-3 whitespace-nowrap">{r.askedAt.toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" })}</td>
                  <td className="p-3">{r.booking.customer.name}<div className="text-xs text-text-muted">{r.booking.customer.phone}</div></td>
                  <td className="p-3">{r.booking.providerUser.name}<div className="text-xs text-text-muted">{r.booking.providerUser.phone}</div></td>
                  <td className="p-3">{r.booking.job.category.name}<div className="text-xs text-text-muted">{r.booking.job.areaLabel}, {r.city}</div></td>
                  <td className="p-3 whitespace-nowrap">{r.currency} {r.booking.priceAfterVisit ? "Price after visit" : r.bidPricePKR.toLocaleString()} → {r.askedPricePKR.toLocaleString()}{r.respondedAt && <div className="text-xs text-text-muted">answered {r.respondedAt.toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "short", timeStyle: "short" })}</div>}{r.note && <div className="max-w-[220px] text-xs text-text-muted">“{r.note}”</div>}</td>
                  <td className="p-3 whitespace-nowrap font-semibold">{r.chargePKR > 0 ? `${r.currency} ${r.chargePKR.toLocaleString()}` : "Free"}</td>
                  <td className={`p-3 font-semibold ${TONE[r.status] ?? ""}`}>{LABEL[r.status] ?? r.status}</td>
                  <td className="p-3 text-xs text-text-muted">
                    {r.customerReason && <div>Customer: {REASON[r.customerReason] ?? r.customerReason}</div>}
                    {r.proReason && <div>Pro: {REASON[r.proReason] ?? r.proReason}</div>}
                  </td>
                  <td className="p-3"><VisitStatusControl id={r.id} status={r.status} note={r.adminNote ?? ""} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
