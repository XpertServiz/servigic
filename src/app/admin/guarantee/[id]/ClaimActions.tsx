"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

const input = "w-full rounded-[10px] border border-border-subtle bg-bg-elevated px-3 py-2 text-sm outline-none focus:border-accent";
const btn = "rounded-[10px] px-4 py-2 text-sm font-bold disabled:opacity-50";

export function ClaimActions(props: {
  id: string;
  finished: boolean;
  rejectReasons: string[];
  candidates: { id: string; label: string }[];
  record: { payDecision: string | null; payAmountPKR: number | null; adminNote: string | null };
  rejectReason: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pro, setPro] = useState("");
  const [reason, setReason] = useState(props.rejectReasons[0] ?? "");
  const [reasonText, setReasonText] = useState("");
  const [pay, setPay] = useState(props.record.payDecision ?? "");
  const [amount, setAmount] = useState(props.record.payAmountPKR?.toString() ?? "");
  const [note, setNote] = useState(props.record.adminNote ?? "");

  async function send(body: object, done: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/guarantee/${props.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed");
      toast.success(done);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {!props.finished && (
        <>
          <section className="rounded-[14px] border border-border-subtle p-5">
            <h2 className="mb-2 font-bold">Reassign to another pro</h2>
            <select className={input} value={pro} onChange={(e) => setPro(e.target.value)}>
              <option value="">Pick a verified pro (same trade and city)</option>
              {props.candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <button className={`${btn} mt-3 bg-accent text-accent-foreground`} disabled={busy || !pro} onClick={() => send({ action: "REASSIGN", providerId: pro }, "Reassigned")}>
              Reassign
            </button>
          </section>

          <section className="rounded-[14px] border border-border-subtle p-5">
            <h2 className="mb-2 font-bold">Reject the claim</h2>
            <select className={input} value={reason} onChange={(e) => setReason(e.target.value)}>
              {props.rejectReasons.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <input className={`${input} mt-2`} placeholder="Details for the customer (optional)" value={reasonText} onChange={(e) => setReasonText(e.target.value)} />
            <div className="mt-3 flex gap-2">
              <button className={`${btn} border border-danger/40 text-danger`} disabled={busy} onClick={() => send({ action: "REJECT", reason: reasonText ? `${reason}: ${reasonText}` : reason }, "Rejected")}>
                Reject
              </button>
              <button className={`${btn} border border-border-subtle`} disabled={busy} onClick={() => send({ action: "CLOSE" }, "Closed")}>
                Close as resolved
              </button>
            </div>
          </section>
        </>
      )}
      {props.rejectReason && <p className="text-sm text-danger sm:col-span-2">Rejected: {props.rejectReason}</p>}

      <section className="rounded-[14px] border border-border-subtle p-5 sm:col-span-2">
        <h2 className="mb-1 font-bold">Who paid the rework (record only)</h2>
        <p className="mb-3 text-xs text-text-muted">No wallet or commission entry is made. This only records the decision.</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <select className={input} value={pay} onChange={(e) => setPay(e.target.value)}>
            <option value="">Not decided</option>
            <option value="SERVIGIC_PAID">Servigic paid</option>
            <option value="ORIGINAL_PRO_WALLET">Original pro charged via wallet</option>
            <option value="NO_CHARGE">No charge</option>
          </select>
          <input className={input} inputMode="numeric" placeholder="Amount PKR" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
          <input className={input} placeholder="Admin note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <button
          className={`${btn} mt-3 border border-accent/40 text-accent`}
          disabled={busy}
          onClick={() => send({ action: "RECORD", payDecision: pay || null, payAmountPKR: amount ? Number(amount) : null, adminNote: note || null }, "Saved")}
        >
          Save
        </button>
      </section>
    </div>
  );
}
