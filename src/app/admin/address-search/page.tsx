import { addressUsage } from "@/lib/addressSearch";

export const dynamic = "force-dynamic";

const TITLE = { autocomplete: "Address suggestions", details: "Picked addresses (map position)" } as const;

export default async function AddressSearchPage() {
  const usage = await addressUsage();
  const anyOut = usage.some((u) => u.left === 0);
  return (
    <div>
      <h1 className="mb-1 font-display text-3xl font-bold">Google address search</h1>
      <p className="mb-6 max-w-3xl text-text-muted">
        When a customer (or you, in Jobs &gt; Post a job for a customer) types a job address, Google suggests matching addresses. Every request is counted here and stops below Google&apos;s free monthly amount, so it never costs money. After that, a free map search (OpenStreetMap) is used until Google&apos;s allowance renews.
        Customers can always type the address and place the pin themselves.
      </p>
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        {usage.map((u) => (
          <div key={u.kind} className="rounded-[14px] border border-border-subtle bg-bg-elevated p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-text-muted">Google free credits this month · {TITLE[u.kind]}</p>
            <p className="mt-2 text-3xl font-extrabold">
              {u.left.toLocaleString()} <span className="text-base font-semibold text-text-muted">left</span>
            </p>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-bg-elevated-2">
              <div className={`h-full ${u.left === 0 ? "bg-danger" : "bg-secondary"}`} style={{ width: `${Math.min(100, (u.used / u.limit) * 100)}%` }} />
            </div>
            <p className="mt-2 text-xs text-text-muted">
              {u.used.toLocaleString()} of {u.limit.toLocaleString()} used (Google&apos;s free amount is about {u.free.toLocaleString()}) · renews {u.resetsOn}
            </p>
          </div>
        ))}
      </div>
      <p className={`mb-8 text-sm font-semibold ${anyOut ? "text-accent" : "text-secondary"}`}>
        {anyOut ? "Now using the free map search until the allowance renews." : "Now using Google suggestions."}
      </p>

      <div className="max-w-3xl rounded-[14px] border border-border-subtle bg-bg-elevated p-5 text-sm">
        <h2 className="mb-2 text-base font-bold">Extra safety in Google Cloud (recommended)</h2>
        <p className="mb-3 text-text-muted">Our count stops requests on our side. A daily limit in Google Cloud stops them on Google&apos;s side too, even if something goes wrong here.</p>
        <ol className="list-decimal space-y-1 pl-5 text-text-muted">
          <li>Open console.cloud.google.com and pick the Servigic project.</li>
          <li>APIs &amp; Services &gt; Enabled APIs &amp; services &gt; Places API (New) &gt; Quotas &amp; System Limits.</li>
          <li>Edit the per-day limit for Autocomplete requests and for Place Details requests: set each to 290 (about 9,000 a month).</li>
          <li>Billing &gt; Budgets &amp; alerts &gt; Create budget: $1, alerts at 50%, 90% and 100%. (An alert only warns; the daily limit is what stops charges.)</li>
        </ol>
      </div>
    </div>
  );
}
