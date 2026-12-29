"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

type MarketRow = { id: string; name: string; countryCode: string; currency: string; visitChargeMin: number; visitChargeMax: number };
const input = "w-28 rounded-[8px] border border-border-subtle bg-bg-elevated-2 px-3 py-2 text-sm";

export function VisitLimitsForm({ markets }: { markets: MarketRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(markets.map((m) => ({ ...m, min: String(m.visitChargeMin), max: String(m.visitChargeMax) })));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/visit-charges", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markets: rows.map((r) => ({ id: r.id, min: Number(r.min) || 0, max: Number(r.max) || 0 })) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save");
      toast.success("Visit charge limits saved");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mb-8">
      <div className="overflow-x-auto rounded-[12px] border border-border-subtle">
        <table className="w-full text-sm">
          <thead className="bg-bg-elevated-2 text-left text-xs uppercase text-text-muted">
            <tr>
              <th className="p-3">Market</th>
              <th className="p-3">Lowest</th>
              <th className="p-3">Highest</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="border-t border-border-subtle">
                <td className="p-3">
                  {r.name} <span className="text-text-muted">({r.countryCode}, {r.currency})</span>
                </td>
                <td className="p-3">
                  <input type="number" min={0} className={input} value={r.min} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, min: e.target.value } : x)))} />
                </td>
                <td className="p-3">
                  <input type="number" min={0} className={input} value={r.max} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, max: e.target.value } : x)))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button onClick={save} disabled={busy} className="mt-3 rounded-[10px] bg-accent px-5 py-2.5 text-sm font-bold text-accent-foreground disabled:opacity-60">
        Save limits
      </button>
    </div>
  );
}

const CHOICES = [
  ["PAID", "Paid in cash"],
  ["WAIVED", "Waived"],
  ["DISPUTED", "Disputed"],
  ["OWED", "Still owed"],
] as const;

/** Admin settles a record (usually a dispute after calling both sides). */
export function VisitStatusControl({ id, status, note }: { id: string; status: string; note: string }) {
  const router = useRouter();
  const [value, setValue] = useState(status);
  const [text, setText] = useState(note);
  const [busy, setBusy] = useState(false);
  if (status === "ASKED" || status === "FREE") return <span className="text-xs text-text-muted">-</span>;
  async function save() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/visit-charges/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: value, adminNote: text }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save");
      toast.success("Saved");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex min-w-[180px] flex-col gap-1">
      <select className="rounded-[8px] border border-border-subtle bg-bg-elevated-2 px-2 py-1 text-xs" value={value} onChange={(e) => setValue(e.target.value)}>
        {!CHOICES.some(([v]) => v === status) && <option value={status}>{status}</option>}
        {CHOICES.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <input className="rounded-[8px] border border-border-subtle bg-bg-elevated-2 px-2 py-1 text-xs" placeholder="Note (optional)" value={text} onChange={(e) => setText(e.target.value)} />
      <button onClick={save} disabled={busy || (value === status && text === note)} className="rounded-[8px] border border-accent/50 px-2 py-1 text-xs font-semibold text-accent disabled:opacity-40">
        Save
      </button>
    </div>
  );
}

type CategoryRow = { id: string; name: string; icon: string; visitChargeMaxPKR: number | null };

/** Highest visit charge per service. Blank = only the market's limit applies; the lower of the two always wins. */
export function CategoryVisitMaxForm({ categories }: { categories: CategoryRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(categories.map((c) => ({ ...c, max: c.visitChargeMaxPKR == null ? "" : String(c.visitChargeMaxPKR) })));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/visit-charges", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categories: rows.map((r) => ({ id: r.id, max: r.max.trim() === "" ? null : Number(r.max) || 0 })) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save");
      toast.success("Service limits saved");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mb-8">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r, i) => (
          <label key={r.id} className="flex items-center justify-between gap-3 rounded-[10px] border border-border-subtle p-2.5 text-sm">
            <span>
              {r.icon} {r.name}
            </span>
            <input type="number" min={0} placeholder="Market limit" className={input} value={r.max} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, max: e.target.value } : x)))} />
          </label>
        ))}
      </div>
      <button onClick={save} disabled={busy} className="mt-3 rounded-[10px] bg-accent px-5 py-2.5 text-sm font-bold text-accent-foreground disabled:opacity-60">
        Save service limits
      </button>
    </div>
  );
}
