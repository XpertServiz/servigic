"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { HonestyConfig, HonestyCard } from "@/lib/paymentCheck";

const area = "w-full rounded-[8px] border border-border-subtle bg-bg-elevated-2 px-3 py-2 text-sm";
const urdu = { direction: "rtl" as const, fontFamily: "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif", lineHeight: 2.2, fontSize: 16 };

function CardEditor({ title, value, onChange }: { title: string; value: HonestyCard; onChange: (v: HonestyCard) => void }) {
  const set = (k: keyof HonestyCard) => (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <div className="mb-6 rounded-[14px] border border-border-subtle bg-bg-elevated p-4">
      <h2 className="mb-3 font-bold">{title}</h2>
      <label className="mb-1 block text-xs font-semibold text-text-muted">Urdu text</label>
      <textarea dir="rtl" rows={4} className={area} style={urdu} value={value.ur} onChange={set("ur")} />
      <label className="mb-1 mt-3 block text-xs font-semibold text-text-muted">Urdu reference</label>
      <input dir="rtl" className={area} style={{ ...urdu, lineHeight: 1.8 }} value={value.refUr} onChange={set("refUr")} />
      <label className="mb-1 mt-3 block text-xs font-semibold text-text-muted">English text</label>
      <textarea rows={3} className={area} value={value.en} onChange={set("en")} />
      <label className="mb-1 mt-3 block text-xs font-semibold text-text-muted">English reference</label>
      <input className={area} value={value.refEn} onChange={set("refEn")} />
    </div>
  );
}

export function HonestyForm({ initial }: { initial: HonestyConfig }) {
  const router = useRouter();
  const [cfg, setCfg] = useState(initial);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/honesty", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cfg) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save");
      toast.success(cfg.enabled ? "Saved. The cards are ON for Pakistan bookings." : "Saved. The cards are OFF.");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="max-w-3xl">
      <label className="mb-6 flex items-center gap-3 rounded-[14px] border border-border-subtle bg-bg-elevated p-4">
        <input type="checkbox" className="h-5 w-5" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
        <span>
          <span className="font-bold">Show the cards</span>
          <span className="block text-xs text-text-muted">Only on Pakistan bookings (the job&apos;s market on the server), in Customer 55 / Pro 51 and newer. Each user can also hide them in the app&apos;s settings.</span>
        </span>
      </label>
      <CardEditor title="Card A (customer and pro payment screens)" value={cfg.cardA} onChange={(cardA) => setCfg({ ...cfg, cardA })} />
      <CardEditor title="Card B (pro job-done screen)" value={cfg.cardB} onChange={(cardB) => setCfg({ ...cfg, cardB })} />
      <button onClick={save} disabled={busy} className="rounded-[10px] bg-accent px-5 py-2.5 text-sm font-bold text-accent-foreground disabled:opacity-60">Save</button>
    </div>
  );
}
