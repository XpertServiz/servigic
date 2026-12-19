"use client";

import { useTxCurrency } from "@/components/i18n/TxCurrency";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Bid } from "@prisma/client";

type VisitRules = { min: number; max: number; typical: number | null; distanceKm: number | null };

/** Same hint as the Pro app: against the usual visit charge here when known, else against the allowed maximum. */
function visitHint(v: number, r: VisitRules): { text: string; tone: string } {
  if (v <= 0) return { text: "🎁 Free visit: customers love this", tone: "text-secondary" };
  const level = r.typical != null && r.typical > 0 ? (v <= r.typical ? 0 : v <= r.typical * 1.3 ? 1 : 2) : v <= r.max * 0.4 ? 0 : v <= r.max * 0.7 ? 1 : 2;
  return [
    { text: "👍 Great, you're likely to be accepted", tone: "text-secondary" },
    { text: "👌 Fair price", tone: "text-accent" },
    { text: "⚠️ High: reduce it or you may lose this customer", tone: "text-danger" },
  ][level];
}

export function BidForm({
  jobId,
  jobStatus,
  existingBid,
  verificationLevel,
  bidWinHintEnabled,
  customerOffer,
  visit,
  fairPrice,
  urgent = false,
}: {
  jobId: string;
  jobStatus: string;
  existingBid: Bid | null;
  verificationLevel: number;
  bidWinHintEnabled: boolean;
  customerOffer?: number | null;
  /** Visit charge rules for this job's market (max 0 = no visit charges here). */
  visit?: VisitRules;
  /** Fair price guide range for this service and city (a guide only, never a limit). */
  fairPrice?: { min: number; max: number; city: string } | null;
  /** Urgent job: the pro may tick "urgent charge included" so the customer understands a higher price. */
  urgent?: boolean;
}) {
  const [urgentIncluded, setUrgentIncluded] = useState(Boolean(existingBid?.urgentChargeIncluded));
  const cur = useTxCurrency();
  const router = useRouter();
  const [price, setPrice] = useState(existingBid?.pricePKR?.toString() ?? "");
  const [eta, setEta] = useState(existingBid?.etaMinutes?.toString() ?? "");
  const [message, setMessage] = useState(existingBid?.message ?? "");
  const [partsNote, setPartsNote] = useState(existingBid?.estimatedPartsNote ?? "");
  // Charged only if the customer refuses a higher price at the home (0 = free visit). Starts at the usual charge here.
  const [visitCharge, setVisitCharge] = useState(
    String(existingBid?.visitChargePKR ?? (visit && visit.max > 0 ? Math.min(visit.max, Math.max(visit.min, visit.typical ?? Math.round((visit.max * 0.4) / 50) * 50)) : 0)),
  );
  const [pending, setPending] = useState(false);
  const [winHint, setWinHint] = useState<{ winProbability: number; isHeuristic: boolean } | null>(null);

  useEffect(() => {
    if (!bidWinHintEnabled || !price || !eta || Number(price) <= 0 || Number(eta) <= 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clearing a stale hint when inputs become invalid
      setWinHint(null);
      return;
    }
    const timeout = setTimeout(async () => {
      try {
        const res = await fetch("/api/ai/bids/win-probability", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId, pricePKR: Number(price), etaMinutes: Number(eta) }),
        });
        if (res.ok) setWinHint(await res.json());
      } catch {
        // silent — this is a nice-to-have hint, not a blocking action
      }
    }, 500);
    return () => clearTimeout(timeout);
  }, [bidWinHintEnabled, jobId, price, eta]);

  if (verificationLevel < 1) {
    return (
      <div className="rounded-[10px] border border-accent/30 bg-accent/10 px-4 py-3 text-sm font-semibold text-accent">
        Complete document verification before you can bid.
      </div>
    );
  }

  if (jobStatus !== "OPEN" && !existingBid) {
    return <p className="text-text-muted">This job is no longer open for bidding.</p>;
  }

  async function submitBid(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      const res = await fetch("/api/bids", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          pricePKR: Number(price),
          etaMinutes: Number(eta),
          message: message || undefined,
          estimatedPartsNote: partsNote || undefined,
          ...(visit && visit.max > 0 ? { visitChargePKR: Number(visitCharge) || 0 } : {}),
          ...(urgent ? { urgentChargeIncluded: urgentIncluded } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to submit bid");
        return;
      }
      toast.success(existingBid ? "Bid updated" : "Bid submitted");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function respondToCounter(action: "accept" | "decline") {
    if (!existingBid) return;
    setPending(true);
    try {
      const res = await fetch(`/api/bids/${existingBid.id}/counter-response`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error();
      toast.success(action === "accept" ? "Counter-offer accepted" : "Counter-offer declined");
      router.refresh();
    } catch {
      toast.error("Failed to respond");
    } finally {
      setPending(false);
    }
  }

  if (existingBid?.status === "COUNTERED") {
    return (
      <div className="rounded-[14px] border border-accent/30 bg-accent/10 p-5">
        <p className="mb-4 font-semibold">
          Customer countered with <span className="text-accent">{cur} {existingBid.counterPricePKR?.toLocaleString()}</span>{" "}
          (your bid was {cur} {existingBid.pricePKR.toLocaleString()})
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => respondToCounter("accept")}
            disabled={pending}
            className="rounded-[8px] bg-accent px-4 py-2 text-sm font-bold text-accent-foreground disabled:opacity-60"
          >
            Accept
          </button>
          <button
            onClick={() => respondToCounter("decline")}
            disabled={pending}
            className="rounded-[8px] border border-danger/40 px-4 py-2 text-sm font-semibold text-danger disabled:opacity-60"
          >
            Decline
          </button>
        </div>
      </div>
    );
  }

  if (existingBid && existingBid.status !== "PENDING") {
    return (
      <div className="rounded-[10px] border border-border-subtle bg-bg-elevated px-4 py-3 text-sm text-text-muted">
        Bid status: <span className="font-bold text-text">{existingBid.status}</span>
        {existingBid.declineReason && ` — ${existingBid.declineReason}`}
      </div>
    );
  }

  // The customer names his price (like inDrive): the pro can accept it as it is, or answer with his own, lower or higher.
  const offer = customerOffer && customerOffer > 0 ? customerOffer : null;
  const priceNum = Number(price) || 0;
  const diffPct = offer && priceNum > 0 ? Math.round(((priceNum - offer) / offer) * 100) : 0;
  const step = offer ? Math.max(5, Math.round((offer * 0.05) / 5) * 5) : 50;

  return (
    <form onSubmit={submitBid} className="flex flex-col gap-4 rounded-[14px] border border-border-subtle bg-bg-elevated p-5">
      {offer && (
        <div className="rounded-[12px] border border-secondary/40 bg-secondary/10 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-secondary">Customer&apos;s offer</div>
          <div className="mb-3 font-display text-3xl font-bold text-secondary">{cur} {offer.toLocaleString()}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setPrice(String(offer))} className="rounded-full bg-secondary px-4 py-2 text-sm font-bold text-secondary-foreground">
              Accept {cur} {offer.toLocaleString()}
            </button>
            <button type="button" onClick={() => setPrice(String(Math.max(step, offer - step)))} className="rounded-full border border-border-subtle px-3 py-2 text-sm">
              Offer lower ({cur} {Math.max(step, offer - step).toLocaleString()})
            </button>
            <button type="button" onClick={() => setPrice(String(offer + step))} className="rounded-full border border-border-subtle px-3 py-2 text-sm">
              Ask for more ({cur} {(offer + step).toLocaleString()})
            </button>
          </div>
          <p className="mt-2 text-xs text-text-muted">Accepting means the customer only has to pick you. Answering with your own price lets him accept it, decline it or send a counter-offer.</p>
        </div>
      )}
      <h3 className="font-bold">{existingBid ? "Edit your bid" : "Submit a bid"}</h3>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="mb-1.5 block text-sm font-semibold text-text-muted">Price ({cur})</label>
          <input
            required
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full rounded-[10px] border border-border-subtle bg-bg-elevated-2 px-4 py-3 outline-none focus:border-accent"
          />
          {fairPrice && (
            <p className="mt-1.5 text-xs text-text-muted">
              {fairPrice.city} mein aam qeemat: Rs {fairPrice.min.toLocaleString()} - {fairPrice.max.toLocaleString()}
              <br />
              <span className="opacity-80">Sirf andaza hai, asal qeemat kaam par depend karti hai.</span>
            </p>
          )}
          {offer && priceNum > 0 && (
            <p className={`mt-1.5 text-xs ${diffPct > 20 ? "text-danger" : diffPct > 0 ? "text-accent" : "text-secondary"}`}>
              {diffPct === 0 ? "Same as the customer's offer: he can pick you straight away." : diffPct < 0 ? `${Math.abs(diffPct)}% below his offer: very likely to be picked.` : `${diffPct}% above his offer: he may decline or counter.`}
            </p>
          )}
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-semibold text-text-muted">ETA (minutes)</label>
          <input
            required
            type="number"
            value={eta}
            onChange={(e) => setEta(e.target.value)}
            className="w-full rounded-[10px] border border-border-subtle bg-bg-elevated-2 px-4 py-3 outline-none focus:border-accent"
          />
        </div>
      </div>
      {urgent && (
        <label className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/5 p-3 text-sm">
          <input type="checkbox" className="mt-1" checked={urgentIncluded} onChange={(e) => setUrgentIncluded(e.target.checked)} />
          <span>
            <b>Urgent charge included</b>
            <span className="block text-xs text-text-muted">Tick this if your price includes extra for coming right away. The customer sees it next to your offer. Nothing is added automatically.</span>
          </span>
        </label>
      )}
      {visit && visit.max > 0 && (
        <div>
          <label className="mb-1.5 block text-sm font-semibold text-text-muted">Visit charge ({cur}): only if the customer refuses a higher price at the home</label>
          <input
            type="number"
            min={visit.min}
            max={visit.max}
            value={visitCharge}
            onChange={(e) => setVisitCharge(e.target.value)}
            className="w-full rounded-[10px] border border-border-subtle bg-bg-elevated-2 px-4 py-3 outline-none focus:border-accent sm:w-1/2"
          />
          {(() => {
            const v = Number(visitCharge) || 0;
            if (v > visit.max || v < visit.min) return <p className="mt-1.5 text-xs text-danger">Must be between {cur} {visit.min.toLocaleString()} and {cur} {visit.max.toLocaleString()}.</p>;
            const h = visitHint(v, visit);
            return <p className={`mt-1.5 text-xs font-semibold ${h.tone}`}>{h.text}</p>;
          })()}
          <p className="mt-1 text-xs text-text-dim">
            Allowed: {cur} {visit.min.toLocaleString()} to {cur} {visit.max.toLocaleString()}
            {visit.distanceKm != null ? ` · The job is about ${visit.distanceKm} km from your base.` : ""} Waived if the customer accepts your price. 0 = free visit.
          </p>
        </div>
      )}
      {winHint && (
        <div className="rounded-[8px] border border-accent/30 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent">
          💡 Price to win: ~{Math.round(winHint.winProbability * 100)}% chance
          {winHint.isHeuristic ? " (estimate)" : ""}
        </div>
      )}
      <div>
        <label className="mb-1.5 block text-sm font-semibold text-text-muted">Estimated parts/materials cost (optional)</label>
        <input
          type="text"
          value={partsNote}
          onChange={(e) => setPartsNote(e.target.value)}
          placeholder={`e.g. ~${cur} 1,500 for pipe fittings`}
          className="w-full rounded-[10px] border border-border-subtle bg-bg-elevated-2 px-4 py-3 outline-none focus:border-accent"
        />
        <p className="mt-1.5 text-xs text-text-dim">
          Shown to the customer as an estimate only — Servigic never collects this. You&apos;ll settle parts payment
          directly with them.
        </p>
      </div>
      <div>
        <label className="mb-1.5 block text-sm font-semibold text-text-muted">Message (optional)</label>
        <textarea
          rows={3}
          value={message ?? ""}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Contact info is automatically removed"
          className="w-full rounded-[10px] border border-border-subtle bg-bg-elevated-2 px-4 py-3 outline-none focus:border-accent"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded-[10px] bg-accent px-6 py-3 font-bold text-accent-foreground disabled:opacity-60"
      >
        {pending ? "Submitting…" : existingBid ? "Update Bid" : "Submit Bid"}
      </button>
    </form>
  );
}
