"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

// The price at the home on the website (same flow as the apps, see src/lib/visitCharge.ts).
// Fixed-price bid: the pro may ask a higher price once; the customer accepts (no visit charge) or refuses (pays only the visit charge).
// "Price after visit" bid: the pro names the price at the home (the visit charge is included in it); work starts only after the
// customer accepts it. A refusal asks both sides why.
export type VisitView = { status: string; chargePKR: number; bidPricePKR: number; askedPricePKR: number; note: string | null; customerReason?: string | null; proReason?: string | null } | null;

const box = "mb-6 rounded-[12px] border border-accent/40 bg-accent/10 p-4 text-sm";
const btn = "rounded-[10px] px-4 py-2 text-sm font-bold disabled:opacity-50";

const CUSTOMER_REASONS: [string, string][] = [
  ["TOO_EXPENSIVE", "Too expensive · Bohat mehnga"],
  ["COMPARE", "I want to compare prices · Doosri qeematein dekhni hain"],
  ["NOT_NOW", "Not needed now · Abhi zaroorat nahin"],
  ["OTHER", "Other · Kuch aur"],
];
const PRO_REASONS: [string, string][] = [
  ["FAIR_PRICE_REFUSED", "Customer refused a fair price · Customer ne munasib qeemat se inkar kiya"],
  ["JOB_BIGGER", "The job was bigger than expected · Kaam andaze se bara tha"],
  ["OTHER", "Other · Kuch aur"],
];

export function VisitChargeSection({
  role,
  bookingId,
  status,
  totalPKR,
  visitChargePKR,
  visit,
  cur,
  priceAfterVisit = false,
}: {
  role: "CUSTOMER" | "PROVIDER";
  bookingId: string;
  status: string;
  totalPKR: number;
  visitChargePKR: number;
  visit: VisitView;
  cur: string;
  priceAfterVisit?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [refusing, setRefusing] = useState(false);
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
      setRefusing(false);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const refused = visit && !["ASKED", "WAIVED"].includes(visit.status);

  // ─── Customer ───
  if (role === "CUSTOMER") {
    if (!visit) {
      if (priceAfterVisit && ["CONFIRMED", "ON_MY_WAY", "ARRIVED", "WORKING"].includes(status)) {
        return (
          <p className="mb-6 text-sm text-text-muted">
            🏠 Price after visit: your pro tells you the price at your home and the work starts only after you accept it here.{" "}
            {visitChargePKR > 0 ? `Visit charge ${money(visitChargePKR)}, included in the final price if you go ahead.` : "The visit is free."}
            <br />
            Pro ghar par qeemat batayega; aap ke qubool karne ke baad hi kaam shuru hoga.{" "}
            {visitChargePKR > 0 ? `Visit charge ${money(visitChargePKR)}, kaam karwane par final qeemat mein shamil.` : "Visit muft hai."}
          </p>
        );
      }
      if (!visitChargePKR || !["CONFIRMED", "ON_MY_WAY", "ARRIVED"].includes(status)) return null;
      return <p className="mb-6 text-sm text-text-muted">🏠 Visit charge {money(visitChargePKR)}: only if you refuse a higher price at your home.</p>;
    }
    if (visit.status === "ASKED") {
      const refuseText = visit.chargePKR > 0 ? `The job ends here and you pay only the visit charge of ${money(visit.chargePKR)}, in cash to the pro.` : "The job ends here. The visit was free, so you pay nothing.";
      return (
        <div className={box}>
          <p className="text-xs font-extrabold uppercase text-accent">{priceAfterVisit ? "Your pro has named the price · Pro ne qeemat batayi" : "Your pro asks a different price"}</p>
          <p className="mt-1 text-base font-bold">{priceAfterVisit ? `Price ${money(visit.askedPricePKR)}` : `Bid ${money(visit.bidPricePKR)} → new price ${money(visit.askedPricePKR)}`}</p>
          {priceAfterVisit && visit.chargePKR > 0 && (
            <p className="mt-1 text-text-muted">
              Visit charge {money(visit.chargePKR)}, included in the final price if you go ahead · kaam karwane par final qeemat mein shamil.
            </p>
          )}
          {visit.note && <p className="mt-1 text-text-muted">“{visit.note}”</p>}
          {refusing ? (
            <div className="mt-3">
              <p className="mb-2 font-semibold">Why are you refusing? · Inkar ki wajah?</p>
              <div className="flex flex-col gap-2">
                {CUSTOMER_REASONS.map(([code, label]) => (
                  <button key={code} disabled={busy} onClick={() => act({ action: "REFUSE", reason: code })} className="rounded-[8px] border border-border-subtle px-4 py-2 text-left hover:border-accent disabled:opacity-50">
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-text-muted">{refuseText}</p>
              <button onClick={() => setRefusing(false)} className="mt-2 text-xs text-text-muted underline">
                Back
              </button>
            </div>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap gap-2">
                <button disabled={busy} onClick={() => act({ action: "ACCEPT" })} className={`${btn} bg-accent text-accent-foreground`}>
                  Accept {money(visit.askedPricePKR)} · Qubool
                </button>
                <button disabled={busy} onClick={() => setRefusing(true)} className={`${btn} border border-danger/50 text-danger`}>
                  Refuse · Inkar
                </button>
              </div>
              <p className="mt-2 text-xs text-text-muted">
                {priceAfterVisit ? "Accept: the work starts." : "Accept: no visit charge."} Refuse: {refuseText}
              </p>
            </>
          )}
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
      if (!["ARRIVED", "WORKING"].includes(status)) {
        return priceAfterVisit && ["CONFIRMED", "ON_MY_WAY"].includes(status) ? (
          <p className="mb-6 text-sm text-text-muted">🏠 Price after visit: once you arrive, enter the price here. The customer must accept it before you start the work.</p>
        ) : null;
      }
      const n = Number(price.replace(/\D/g, "")) || 0;
      const min = priceAfterVisit ? Math.max(1, visitChargePKR) : totalPKR + 1;
      const tooLow = n > 0 && n < min;
      return open || priceAfterVisit ? (
        <div className={box}>
          <p className="text-xs font-extrabold uppercase text-accent">{priceAfterVisit ? "Enter the price · Qeemat likhein" : "Price higher than your bid?"}</p>
          <p className="mt-1 text-text-muted">
            {priceAfterVisit
              ? `Your full price for the job${visitChargePKR > 0 ? `, with your visit charge of ${money(visitChargePKR)} included` : ""}. The customer accepts it in the app before you start. If they refuse, they pay ${visitChargePKR > 0 ? `only the visit charge` : "nothing (your visit was free)"}.`
              : `Ask the customer for a new total price. If they refuse, the job ends and they pay ${visitChargePKR > 0 ? `your visit charge of ${money(visitChargePKR)}` : "nothing (your visit was free)"}.`}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <input className="rounded-[10px] border border-border-subtle bg-bg-elevated px-3 py-2" inputMode="numeric" placeholder={priceAfterVisit ? `Total price (at least ${min})` : `New total price (more than ${totalPKR})`} value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} />
            <input className="rounded-[10px] border border-border-subtle bg-bg-elevated px-3 py-2" placeholder="What is included? (optional)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {tooLow && <p className="mt-1 text-xs text-danger">{priceAfterVisit ? `The price must be at least your visit charge (${money(visitChargePKR)}).` : `The new price must be higher than your bid (${money(totalPKR)}).`}</p>}
          <div className="mt-3 flex gap-2">
            <button disabled={busy || n < min} onClick={() => act({ action: "ASK", pricePKR: n, ...(note.trim() ? { note: note.trim() } : {}) })} className={`${btn} bg-accent text-accent-foreground`}>
              Send to the customer
            </button>
            {!priceAfterVisit && (
              <button onClick={() => setOpen(false)} className={`${btn} border border-border-subtle`}>
                Cancel
              </button>
            )}
          </div>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="mb-6 text-sm font-bold text-accent">
          💬 Price higher than your bid?
        </button>
      );
    }
    if (refused && !visit.proReason) {
      return (
        <div className={box}>
          {visit.status === "OWED" && <p className="mb-2 font-bold">The customer refused. Collect your visit charge of {money(visit.chargePKR)} in cash.</p>}
          <p className="mb-2 font-semibold">Why do you think the price was refused? · Aap ke khayal mein inkar kyun hua?</p>
          <div className="flex flex-col gap-2">
            {PRO_REASONS.map(([code, label]) => (
              <button key={code} disabled={busy} onClick={() => act({ action: "PRO_REASON", reason: code })} className="rounded-[8px] border border-border-subtle px-4 py-2 text-left hover:border-accent disabled:opacity-50">
                {label}
              </button>
            ))}
          </div>
        </div>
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
        ? priceAfterVisit
          ? `Price ${money(visit.askedPricePKR)} accepted${visit.chargePKR > 0 ? ` (visit charge ${money(visit.chargePKR)} included)` : ""}.`
          : `New price ${money(visit.askedPricePKR)} accepted. No visit charge.`
        : visit?.status === "PRO_MARKED"
          ? "Waiting for the customer to confirm the payment."
          : visit?.status === "PAID"
            ? `Visit charge paid: ${money(visit.chargePKR)}`
            : visit?.status === "DISPUTED"
              ? "Visit charge disputed. Servigic support will look into it."
              : visit?.status === "FREE"
                ? "The price was refused. The visit was free."
                : null;
  return line ? <p className={`mb-6 text-sm font-semibold ${visit?.status === "DISPUTED" ? "text-danger" : "text-text-muted"}`}>🏠 {line}</p> : null;
}
