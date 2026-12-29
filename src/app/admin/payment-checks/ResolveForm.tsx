"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export function ResolveForm({ id, agreed, customer, pro }: { id: string; agreed: number; customer: number | null; pro: number | null }) {
  const router = useRouter();
  const [amount, setAmount] = useState(String(customer ?? pro ?? agreed));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!confirm(`Decide PKR ${Number(amount).toLocaleString()} was paid? ${Number(amount) !== agreed ? "The commission will be corrected once to match." : "The commission stays as charged."}`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/payment-checks/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decidedPKR: Number(amount) || 0, ...(note.trim() ? { note: note.trim() } : {}) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save");
      toast.success(data.correctionPKR ? `Saved. Commission corrected by PKR ${data.correctionPKR}.` : "Saved.");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const chip = "rounded-full border border-border-subtle px-2.5 py-1 text-xs font-semibold hover:border-accent";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        <button className={chip} onClick={() => setAmount(String(agreed))}>Agreed {agreed.toLocaleString()}</button>
        {customer != null && <button className={chip} onClick={() => setAmount(String(customer))}>Customer {customer.toLocaleString()}</button>}
        {pro != null && <button className={chip} onClick={() => setAmount(String(pro))}>Pro {pro.toLocaleString()}</button>}
      </div>
      <input className="w-36 rounded-[8px] border border-border-subtle bg-bg-elevated-2 px-3 py-2 text-sm" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
      <input className="rounded-[8px] border border-border-subtle bg-bg-elevated-2 px-3 py-2 text-sm" placeholder="Note (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <button disabled={busy || amount === ""} onClick={save} className="w-fit rounded-[10px] bg-accent px-4 py-2 text-sm font-bold text-accent-foreground disabled:opacity-50">
        Decide amount
      </button>
    </div>
  );
}
