"use client";

import { useTxCurrency } from "@/components/i18n/TxCurrency";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DECLINE_REASONS } from "@/lib/validation/bid";
import { VerificationBadge } from "@/components/ui/VerificationBadge";
import { ProviderAvatar } from "@/components/ui/ProviderAvatar";

type BidView = {
  id: string;
  proLabel: string;
  pricePKR: number;
  priceAfterVisit: boolean;
  visitChargePKR: number;
  voiceNoteUrl: string | null;
  etaMinutes: number;
  message: string | null;
  estimatedPartsNote: string | null;
  status: string;
  counterPricePKR: number | null;
  ratingAvg: number;
  ratingCount: number;
  jobsCompleted: number;
  verificationLevel: number;
  tradeIcon: string;
  distanceBand: string;
};

type SortKey = "price" | "rating" | "eta" | "distance";

export function BidList({ bids, jobStatus }: { bids: BidView[]; jobStatus: string }) {
  const cur = useTxCurrency();
  const router = useRouter();
  const [sortKey, setSortKey] = useState<SortKey>("price");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [declineTarget, setDeclineTarget] = useState<BidView | null>(null);
  const [counterTarget, setCounterTarget] = useState<BidView | null>(null);
  const [counterPrice, setCounterPrice] = useState("");

  const sorted = useMemo(() => {
    const copy = [...bids];
    switch (sortKey) {
      case "rating":
        return copy.sort((a, b) => b.ratingAvg - a.ratingAvg);
      case "eta":
        return copy.sort((a, b) => a.etaMinutes - b.etaMinutes);
      case "distance":
        return copy.sort((a, b) => a.distanceBand.localeCompare(b.distanceBand));
      default:
        // Fixed prices first, cheapest first; "price after visit" bids follow, lowest visit charge first.
        return copy.sort((a, b) => Number(a.priceAfterVisit) - Number(b.priceAfterVisit) || (a.priceAfterVisit ? a.visitChargePKR - b.visitChargePKR : a.pricePKR - b.pricePKR));
    }
  }, [bids, sortKey]);

  async function accept(bidId: string) {
    setPendingId(bidId);
    try {
      const res = await fetch(`/api/bids/${bidId}/accept`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to accept bid");
        return;
      }
      toast.success("Bid accepted — proceed to payment");
      router.push(`/bookings/${data.booking.id}`);
    } finally {
      setPendingId(null);
    }
  }

  async function submitDecline(reason: (typeof DECLINE_REASONS)[number]) {
    if (!declineTarget) return;
    setPendingId(declineTarget.id);
    try {
      const res = await fetch(`/api/bids/${declineTarget.id}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) throw new Error();
      toast.success("Bid declined");
      setDeclineTarget(null);
      router.refresh();
    } catch {
      toast.error("Failed to decline");
    } finally {
      setPendingId(null);
    }
  }

  async function submitCounter() {
    if (!counterTarget || !counterPrice) return;
    setPendingId(counterTarget.id);
    try {
      const res = await fetch(`/api/bids/${counterTarget.id}/counter`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ counterPricePKR: Number(counterPrice) }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to send counter-offer");
        return;
      }
      toast.success("Counter-offer sent");
      setCounterTarget(null);
      setCounterPrice("");
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  if (jobStatus !== "OPEN" && bids.length === 0) {
    return <p className="text-text-muted">This job is no longer accepting bids.</p>;
  }

  return (
    <div>
      <div className="mb-4 flex gap-2">
        {(["price", "rating", "eta", "distance"] as SortKey[]).map((k) => (
          <button
            key={k}
            onClick={() => setSortKey(k)}
            className={`rounded-full border px-3 py-1.5 text-xs font-bold capitalize ${
              sortKey === k ? "border-accent bg-accent text-accent-foreground" : "border-border-subtle text-text-muted"
            }`}
          >
            {k}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        {sorted.map((bid) => (
          <div key={bid.id} className="rounded-[14px] border border-border-subtle bg-bg-elevated p-5">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <ProviderAvatar verificationLevel={bid.verificationLevel} fallbackIcon={bid.tradeIcon} size="md" />
                <div>
                  <div className="mb-1 flex items-center gap-2">
                    <span className="font-bold">{bid.proLabel}</span>
                    <VerificationBadge level={bid.verificationLevel} />
                  </div>
                  <div className="text-xs text-text-muted">
                    {bid.ratingCount > 0 ? `${bid.ratingAvg.toFixed(1)}★` : "New"} · {bid.jobsCompleted} jobs · {bid.distanceBand}
                  </div>
                </div>
              </div>
              <div className="text-right">
                {bid.priceAfterVisit ? (
                  <>
                    <div className="inline-block rounded-full bg-accent/15 px-2.5 py-1 text-xs font-bold text-accent">Price after visit · Visit ke baad qeemat</div>
                    <div className="mt-1 text-sm font-semibold">{bid.visitChargePKR > 0 ? `Visit charge ${cur} ${bid.visitChargePKR.toLocaleString()}` : "Free visit · Muft visit"}</div>
                  </>
                ) : (
                  <>
                    <div className="text-[10px] font-bold uppercase tracking-wide text-text-dim">Labor · protected</div>
                    <div className="font-display text-xl font-bold text-accent">{cur} {bid.pricePKR.toLocaleString()}</div>
                    {bid.visitChargePKR > 0 && <div className="text-xs text-text-muted">Visit charge {cur} {bid.visitChargePKR.toLocaleString()}</div>}
                  </>
                )}
                <div className="text-xs text-text-muted">ETA {bid.etaMinutes} min</div>
              </div>
            </div>
            {bid.estimatedPartsNote && (
              <p className="mb-3 text-xs text-text-muted">
                🔧 Estimated parts: <span className="font-semibold">{bid.estimatedPartsNote}</span> — pay your pro
                directly, not collected by Servigic.
              </p>
            )}
            {bid.priceAfterVisit && (
              <p className="mb-3 rounded-[8px] bg-accent/5 p-3 text-xs text-text-muted">
                The pro tells you the price at your home. Work starts only after you accept it here.{" "}
                {bid.visitChargePKR > 0
                  ? `Visit charge ${cur} ${bid.visitChargePKR.toLocaleString()}, included in the final price if you go ahead. If you refuse, you pay only the visit charge.`
                  : "The visit is free, even if you refuse the price."}
                <br />
                Pro aap ke ghar par qeemat batayega. Aap ke qubool karne ke baad hi kaam shuru hoga.{" "}
                {bid.visitChargePKR > 0
                  ? `Visit charge ${cur} ${bid.visitChargePKR.toLocaleString()}, kaam karwane par final qeemat mein shamil. Inkar par sirf visit charge.`
                  : "Visit muft hai, chahe aap qeemat se inkar karein."}
              </p>
            )}
            {bid.voiceNoteUrl && (
              <div className="mb-3">
                <div className="mb-1 text-xs font-semibold text-text-muted">🎤 Voice note from the pro · Pro ka voice note</div>
                <audio controls preload="none" src={bid.voiceNoteUrl} className="h-9 w-full max-w-sm" />
              </div>
            )}
            {bid.message && <p className="mb-3 text-sm text-text-muted">{bid.message}</p>}
            {bid.status === "COUNTERED" && (
              <p className="mb-3 text-sm font-semibold text-accent">
                Your counter-offer of {cur} {bid.counterPricePKR?.toLocaleString()} is pending the pro&apos;s response.
              </p>
            )}
            {bid.status === "PENDING" && (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => accept(bid.id)}
                  disabled={pendingId === bid.id}
                  className="rounded-[8px] bg-accent px-4 py-2 text-sm font-bold text-accent-foreground disabled:opacity-60"
                >
                  Accept
                </button>
                {!bid.priceAfterVisit && (
                  <button
                    onClick={() => setCounterTarget(bid)}
                    className="rounded-[8px] border border-border-subtle px-4 py-2 text-sm font-semibold hover:border-accent"
                  >
                    Counter-offer
                  </button>
                )}
                <button
                  onClick={() => setDeclineTarget(bid)}
                  className="rounded-[8px] border border-danger/40 px-4 py-2 text-sm font-semibold text-danger"
                >
                  Decline
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {declineTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
          <div className="w-full max-w-sm rounded-[14px] border border-border-subtle bg-bg-elevated p-6">
            <h3 className="mb-4 font-bold">Why are you declining?</h3>
            <div className="flex flex-col gap-2">
              {DECLINE_REASONS.map((r) => (
                <button
                  key={r}
                  onClick={() => submitDecline(r)}
                  className="rounded-[8px] border border-border-subtle px-4 py-2.5 text-left text-sm hover:border-accent"
                >
                  {r}
                </button>
              ))}
            </div>
            <button onClick={() => setDeclineTarget(null)} className="mt-4 text-sm text-text-muted">
              Cancel
            </button>
          </div>
        </div>
      )}

      {counterTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
          <div className="w-full max-w-sm rounded-[14px] border border-border-subtle bg-bg-elevated p-6">
            <h3 className="mb-1 font-bold">Send a counter-offer</h3>
            <p className="mb-4 text-xs text-text-muted">Current bid: {cur} {counterTarget.pricePKR.toLocaleString()}. One counter-offer per bid.</p>
            <input
              type="number"
              value={counterPrice}
              onChange={(e) => setCounterPrice(e.target.value)}
              placeholder={`Your price in ${cur}`}
              className="mb-4 w-full rounded-[10px] border border-border-subtle bg-bg-elevated-2 px-4 py-3 outline-none focus:border-accent"
            />
            <div className="flex gap-2">
              <button
                onClick={submitCounter}
                disabled={!counterPrice || pendingId === counterTarget.id}
                className="flex-1 rounded-[8px] bg-accent px-4 py-2.5 text-sm font-bold text-accent-foreground disabled:opacity-60"
              >
                Send
              </button>
              <button
                onClick={() => setCounterTarget(null)}
                className="rounded-[8px] border border-border-subtle px-4 py-2.5 text-sm font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
