"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

// The price at the home on the website (same flow as the apps, see src/lib/visitCharge.ts).
// Customer: accept the higher price (no visit charge) or refuse (pay only the visit charge), then confirm it was paid.
// Pro: ask a higher price once arrived, then mark the visit charge as received in cash.
export type VisitView = { status: string; chargePKR: number; bidPricePKR: number; askedPricePKR: number; note: string | null } | null;

const box = "mb-6 rounded-[12px] border border-accent/40 bg-accent/10 p-4 text-sm";
const btn = "rounded-[10px] px-4 py-2 text-sm font-bold disabled:opacity-50";

export function VisitChargeSection({ role, bookingId, status, totalPKR, visitChargePKR, visit, cur }: { role: "CUSTOMER" | "PROVIDER"; bookingId: string; status: string; totalPKR: number; visitChargePKR: number; visit: VisitView; cur: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const money = (n: number) => `${cur} ${n.toLocaleString()}`;

  // Keep the page fresh while the other side may answer (the web page does not get push updates).
  const waiting = ["ARRIVED", "WORKING"].includes(status) || ["ASKED", "OWED", "PRO_MARKED"].includes(visit?.status ?? "");
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => router.refresh(), 20000);
    return () => clearInterval(t);
  }, [waiting, router]);

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch(`/api/mobile/bookings/${bookingId}/visit`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // ─── Customer ───
  if (role === "CUSTOMER") {
    if (!visit) {
      if (!visitChargePKR || !["CONFIRMED", "ON_MY_WAY", "ARRIVED"].includes(status)) return null;
      return <p className="mb-6 text-sm text-text-muted">🏠 Visit charge {money(visitChargePKR)}: only if you refuse a higher price at your home.</p>;
    }
    if (visit.status === "ASKED") {
      const refuseText = visit.chargePKR > 0 ? `The job ends here and you pay only the visit charge of ${money(visit.chargePKR)}, in cash to the pro.` : "The job ends here. The visit was free, so you pay nothing.";
      return (
        <div className={box}>
          <p className="text-xs font-extrabold uppercase text-accent">Your pro asks a different price</p>
          <p className="mt-1 text-base font-bold">
            Bid {money(visit.bidPricePKR)} → new price {money(visit.askedPricePKR)}
          </p>
          {visit.note && <p className="mt-1 text-text-muted">“{visit.note}”</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => act({ action: "ACCEPT" })} className={`${btn} bg-accent text-accent-foreground`}>
              Accept {money(visit.askedPricePKR)}
            </button>
            <button disabled={busy} onClick={() => confirm(`Refuse the new price?\n\n${refuseText}`) && act({ action: "REFUSE" })} className={`${btn} border border-danger/50 text-danger`}>
              Refuse
            </button>
          </div>
          <p className="mt-2 text-xs text-text-muted">Accept: no visit charge. Refuse: {refuseText}</p>
        </div>
      );
    }
    if (visit.status === "OWED" || visit.status === "PRO_MARKED") {
      return (
        <div className={box}>
          <p className="font-bold">{visit.status === "OWED" ? `Please pay the pro the visit charge of ${money(visit.chargePKR)} in cash.` : `Your pro says you paid the visit charge of ${money(visit.chargePKR)}. Did you?`}</p>
          <div className="mt-3 flex gap-2">
            <button disabled={busy} onClick={() => act({ action: "CONFIRM_PAID" })} className={`${btn} bg-accent text-accent-foreground`}>
              Yes, I paid
            </button>
            <button disabled={busy} onClick={() => act({ action: "NOT_PAID" })} className={`${btn} border border-border-subtle`}>
              No, I did not
            </button>
          </div>
        </div>
      );
    }
  }

  // ─── Pro ───
  if (role === "PROVIDER") {
    if (!visit) {
      if (!["ARRIVED", "WORKING"].includes(status)) return null;
      const n = Number(price.replace(/\D/g, "")) || 0;
      return open ? (
        <div className={box}>
          <p className="text-xs font-extrabold uppercase text-accent">Price higher than your bid?</p>
          <p className="mt-1 text-text-muted">
            Ask the customer for a new total price. If they refuse, the job ends and they pay {visitChargePKR > 0 ? `your visit charge of ${money(visitChargePKR)}` : "nothing (your visit was free)"}.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <input className="rounded-[10px] border border-border-subtle bg-bg-elevated px-3 py-2" inputMode="numeric" placeholder={`New total price (more than ${totalPKR})`} value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} />
            <input className="rounded-[10px] border border-border-subtle bg-bg-elevated px-3 py-2" placeholder="Why? (optional)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {n > 0 && n <= totalPKR && <p className="mt-1 text-xs text-danger">The new price must be higher than your bid ({money(totalPKR)}).</p>}
          <div className="mt-3 flex gap-2">
            <button disabled={busy || n <= totalPKR} onClick={() => act({ action: "ASK", pricePKR: n, ...(note.trim() ? { note: note.trim() } : {}) })} className={`${btn} bg-accent text-accent-foreground`}>
              Send to the customer
            </button>
            <button onClick={() => setOpen(false)} className={`${btn} border border-border-subtle`}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="mb-6 text-sm font-bold text-accent">
          💬 Price higher than your bid?
        </button>
      );
    }
    if (visit.status === "OWED") {
      return (
        <div className={box}>
          <p className="font-bold">The customer refused. Collect your visit charge of {money(visit.chargePKR)} in cash.</p>
          <button disabled={busy} onClick={() => act({ action: "PRO_RECEIVED" })} className={`${btn} mt-3 bg-accent text-accent-foreground`}>
            I received the visit charge
          </button>
        </div>
      );
    }
  }

  // Settled or waiting: one line, both sides.
  const line =
    visit?.status === "ASKED"
      ? `Waiting for the customer to answer ${money(visit.askedPricePKR)}.`
      : visit?.status === "WAIVED"
        ? `New price ${money(visit.askedPricePKR)} accepted. No visit charge.`
        : visit?.status === "PRO_MARKED"
          ? "Waiting for the customer to confirm the payment."
          : visit?.status === "PAID"
            ? `Visit charge paid: ${money(visit.chargePKR)}`
            : visit?.status === "DISPUTED"
              ? "Visit charge disputed. Servigic support will look into it."
              : visit?.status === "FREE"
                ? "The new price was refused. The visit was free."
                : null;
  return line ? <p className={`mb-6 text-sm font-semibold ${visit?.status === "DISPUTED" ? "text-danger" : "text-text-muted"}`}>🏠 {line}</p> : null;
}
