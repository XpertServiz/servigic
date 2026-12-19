"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export interface GuideRow {
  categoryId: string;
  subServiceId: string;
  label: string;
  isCategory: boolean;
  mode: "MANUAL" | "AUTO" | "HIDDEN";
  manualMinPKR: number | null;
  manualMaxPKR: number | null;
  autoMinPKR: number | null;
  autoMaxPKR: number | null;
  autoSample: number;
}

const cell = "rounded-[8px] border border-border-subtle bg-bg-elevated-2 px-2 py-1.5 text-sm outline-none focus:border-accent";
const num = (v: string) => (v.replace(/\D/g, "") === "" ? null : Number(v.replace(/\D/g, "")));

export function PriceGuideEditor({ city, cities, rows: initial, minJobs }: { city: string; cities: string[]; rows: GuideRow[]; minJobs: number }) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [dirty, setDirty] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");

  const edit = (i: number, patch: Partial<GuideRow>) => {
    setRows((cur) => cur.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    setDirty((cur) => new Set(cur).add(i));
  };

  async function call(body: object) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/price-guide", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed");
      return data;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const changed = [...dirty].map((i) => rows[i]).map((r) => ({ categoryId: r.categoryId, subServiceId: r.subServiceId, city, mode: r.mode, manualMinPKR: r.manualMinPKR, manualMaxPKR: r.manualMaxPKR }));
    if (changed.length === 0) return;
    try {
      await call({ rows: changed });
      toast.success(`Saved ${changed.length} row${changed.length === 1 ? "" : "s"}`);
      setDirty(new Set());
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function recompute() {
    try {
      const r = await call({ action: "RECOMPUTE" });
      toast.success(`Recalculated: ${r.ready} automatic range${r.ready === 1 ? "" : "s"} ready`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const visible = rows.map((r, i) => ({ r, i })).filter(({ r }) => !filter || r.label.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-text-muted">City</label>
          <select className={cell} value={city} onChange={(e) => router.push(`/admin/price-guide?city=${encodeURIComponent(e.target.value)}`)}>
            {cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <input className={cell} placeholder="Filter services" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button onClick={save} disabled={busy || dirty.size === 0} className="rounded-[10px] bg-accent px-5 py-2 text-sm font-bold text-accent-foreground disabled:opacity-50">
          Save {dirty.size > 0 ? `(${dirty.size})` : ""}
        </button>
        <button onClick={recompute} disabled={busy} className="rounded-[10px] border border-border-subtle px-4 py-2 text-sm font-semibold disabled:opacity-50">
          Recalculate automatic now
        </button>
      </div>

      <div className="overflow-x-auto rounded-[14px] border border-border-subtle">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-bg-elevated text-left text-xs uppercase tracking-wide text-text-muted">
            <tr>
              <th className="p-3">Service</th>
              <th className="p-3">Mode</th>
              <th className="p-3">Manual min (Rs)</th>
              <th className="p-3">Manual max (Rs)</th>
              <th className="p-3">Automatic (last 90 days)</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(({ r, i }) => (
              <tr key={`${r.categoryId}-${r.subServiceId}`} className={`border-t border-border-subtle ${r.isCategory ? "bg-bg-elevated/60" : ""} ${dirty.has(i) ? "outline outline-1 outline-accent/40" : ""}`}>
                <td className={`p-3 ${r.isCategory ? "font-bold" : "pl-8"}`}>{r.label}</td>
                <td className="p-3">
                  <select className={cell} value={r.mode} onChange={(e) => edit(i, { mode: e.target.value as GuideRow["mode"] })}>
                    <option value="AUTO">Automatic</option>
                    <option value="MANUAL">Manual</option>
                    <option value="HIDDEN">Hidden</option>
                  </select>
                </td>
                <td className="p-3">
                  <input className={`${cell} w-28`} inputMode="numeric" value={r.manualMinPKR ?? ""} onChange={(e) => edit(i, { manualMinPKR: num(e.target.value) })} />
                </td>
                <td className="p-3">
                  <input className={`${cell} w-28`} inputMode="numeric" value={r.manualMaxPKR ?? ""} onChange={(e) => edit(i, { manualMaxPKR: num(e.target.value) })} />
                </td>
                <td className="p-3 text-xs text-text-muted">
                  {r.autoSample >= minJobs && r.autoMinPKR != null ? (
                    <span className="text-secondary">
                      Rs {r.autoMinPKR.toLocaleString()} - {r.autoMaxPKR?.toLocaleString()} ({r.autoSample} jobs)
                    </span>
                  ) : (
                    `${r.autoSample} of ${minJobs} jobs needed`
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
