"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DeleteUserButton } from "../users/DeleteUserButton";
import type { ProviderProfile } from "@prisma/client";
import { TRADE_LABELS } from "@/lib/trades";
import { ImageLightbox, type LightboxImage } from "@/components/ui/ImageLightbox";
import { VerificationBadge } from "@/components/ui/VerificationBadge";
import { ProviderAvatar } from "@/components/ui/ProviderAvatar";

type ProviderWithUser = ProviderProfile & {
  user: { name: string; phone: string; city: string | null; createdAt: Date };
};

const DISPATCH_STATUS_TONE: Record<string, string> = {
  NORMAL: "text-secondary border-secondary/30 bg-secondary/10",
  WARNED: "text-accent border-accent/30 bg-accent/10",
  THROTTLED: "text-accent border-accent/30 bg-accent/10",
  SUSPENDED: "text-danger border-danger/30 bg-danger/10",
};

type PendingSkill = { id: string; trade: string; certificateRequested: boolean };

export function ProviderRow({
  provider,
  canDelete = false,
  pendingSkills = [],
  refusal = null,
  risk = null,
}: {
  provider: ProviderWithUser;
  canDelete?: boolean;
  pendingSkills?: PendingSkill[];
  refusal?: { asks: number; refused: number; rate: number; flagged: boolean } | null;
  risk?: { mismatches: number; lateCancels: number; hiddenNumbers: number; reasons: string[] } | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const docs: LightboxImage[] = [
    provider.cnicUrl ? { url: provider.cnicUrl, label: "CNIC" } : null,
    provider.cnicBackUrl ? { url: provider.cnicBackUrl, label: "ID back" } : null,
    provider.selfieUrl ? { url: provider.selfieUrl, label: "Selfie" } : null,
    provider.policeCertUrl ? { url: provider.policeCertUrl, label: "Police Certificate" } : null,
  ].filter((d): d is LightboxImage => d !== null);

  async function setLevel(level: number) {
    setPending(true);
    try {
      const res = await fetch(`/api/admin/providers/${provider.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verificationLevel: level }),
      });
      if (!res.ok) throw new Error();
      toast.success(`Set to Level ${level}`);
      router.refresh();
    } catch {
      toast.error("Failed to update");
    } finally {
      setPending(false);
    }
  }

  async function suspend() {
    setPending(true);
    try {
      const res = await fetch(`/api/admin/providers/${provider.id}/suspend`, { method: "POST" });
      if (!res.ok) throw new Error();
      toast.success("Suspended");
      router.refresh();
    } catch {
      toast.error("Failed to suspend");
    } finally {
      setPending(false);
    }
  }

  async function approveFace() {
    setPending(true);
    try {
      const res = await fetch(`/api/admin/providers/${provider.id}/face-approve`, { method: "POST" });
      if (!res.ok) throw new Error();
      toast.success("Face check approved");
      router.refresh();
    } catch {
      toast.error("Failed to approve");
    } finally {
      setPending(false);
    }
  }

  // One click: approve a skill the pro asked for (same rules as Admin > Trade approvals, e.g. the maximum per pro).
  async function approveSkill(id: string, name: string) {
    setPending(true);
    try {
      const res = await fetch(`/api/admin/trade-requests/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "approve" }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed");
      toast.success(`${name} approved`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(false);
    }
  }

  const docsComplete = Boolean(provider.cnicUrl && provider.cnicBackUrl && provider.selfieUrl);

  function openDoc(label: string) {
    const index = docs.findIndex((d) => d.label === label);
    if (index >= 0) setLightboxIndex(index);
  }

  return (
    <tr className="border-t border-border-subtle">
      <td className="p-4">
        <div className="flex items-center gap-3">
          <ProviderAvatar
            photoUrl={provider.selfieUrl}
            photoQualityOk={provider.photoQualityOk}
            verificationLevel={provider.verificationLevel}
            fallbackIcon={TRADE_LABELS[provider.trades[0]]?.icon ?? "👤"}
            size="sm"
          />
          <div>
            <div className="font-semibold">{provider.displayName || provider.user.name}</div>
            <div className="text-xs text-text-muted">Pro #{provider.serialNumber}</div>
          </div>
        </div>
      </td>
      <td className="p-4 text-text-muted">
        {provider.user.phone}
        <br />
        {provider.user.city}
      </td>
      <td className="p-4 text-text-muted">
        <div className="flex max-w-[260px] flex-wrap gap-1">
          {provider.trades.map((t) => (
            <span key={t} className="rounded-full border border-secondary/30 bg-secondary/10 px-2 py-0.5 text-[11px] font-semibold text-secondary">
              {TRADE_LABELS[t]?.icon} {TRADE_LABELS[t]?.name ?? t}
            </span>
          ))}
          {pendingSkills.map((s) => {
            const name = TRADE_LABELS[s.trade]?.name ?? s.trade;
            return (
              <span key={s.id} className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
                ⏳ {TRADE_LABELS[s.trade]?.icon} {name}
                {s.certificateRequested ? (
                  <a href="/admin/trades" className="underline" title="A certificate was asked for: review it in Trade approvals">
                    cert
                  </a>
                ) : (
                  <button disabled={pending} onClick={() => approveSkill(s.id, name)} className="rounded-full bg-accent px-1.5 text-accent-foreground disabled:opacity-50" title={`Approve ${name}`}>
                    ✓
                  </button>
                )}
              </span>
            );
          })}
          {provider.trades.length === 0 && pendingSkills.length === 0 && <span>—</span>}
        </div>
        {risk && risk.reasons.length > 0 && (
          <div className="mt-1 text-[11px] font-semibold text-danger" title="Flag only: nothing happens automatically">
            ⚠ {risk.reasons.join(" · ")}
          </div>
        )}
        {refusal && refusal.asks > 0 && (
          <div className={`mt-1 text-[11px] font-semibold ${refusal.flagged ? "text-danger" : "text-text-muted"}`}>
            {refusal.flagged ? "⚠ " : ""}Price refused {refusal.refused}/{refusal.asks} ({Math.round(refusal.rate * 100)}%)
          </div>
        )}
        {provider.faceReviewAt && (
          <div className="mt-1 text-[11px] font-semibold text-danger">
            Face check failed {provider.faceFailCount}× (best match {provider.faceLastScore ?? "?"}%).{" "}
            <button onClick={approveFace} disabled={pending} className="underline">Approve</button>
          </div>
        )}
        {provider.trades.length === 0 && provider.verificationLevel >= 1 && (
          <div className="mt-1 text-[11px] font-semibold text-danger">No approved skill: gets no jobs</div>
        )}
      </td>
      <td className="p-4">
        <div className="flex gap-2 text-xs">
          <DocLink label="CNIC" available={Boolean(provider.cnicUrl)} onClick={() => openDoc("CNIC")} />
          <DocLink label="ID back" available={Boolean(provider.cnicBackUrl)} onClick={() => openDoc("ID back")} />
          <DocLink label="Selfie" available={Boolean(provider.selfieUrl)} onClick={() => openDoc("Selfie")} />
          <DocLink label="Police" available={Boolean(provider.policeCertUrl)} onClick={() => openDoc("Police Certificate")} />
        </div>
      </td>
      <td className="p-4">
        <VerificationBadge level={provider.verificationLevel} />
        {provider.verificationLevel === 0 && (
          <div className={`mt-1 text-[11px] font-semibold ${docsComplete ? "text-accent" : "text-text-dim"}`}>{docsComplete ? "Documents in: ready to approve" : "Documents missing"}</div>
        )}
      </td>
      <td className="p-4 text-text-muted">
        {provider.ratingCount > 0 ? `${provider.ratingAvg.toFixed(1)}★ (${provider.jobsCompleted})` : "—"}
      </td>
      <td className="p-4">
        <span className={`rounded-full border px-2 py-1 text-xs font-bold ${DISPATCH_STATUS_TONE[provider.dispatchStatus] ?? ""}`}>
          {provider.dispatchStatus}
        </span>
        {provider.dispatchBlockedReason && (
          <div className="mt-1 text-[10px] text-text-muted">{provider.dispatchBlockedReason}</div>
        )}
      </td>
      <td className="p-4">
        <div className="flex flex-wrap gap-1.5">
          {provider.verificationLevel === 0 && docsComplete && (
            <button
              disabled={pending}
              onClick={() => setLevel(1)}
              title="Level 1: verified, can bid. Also approves the trades chosen at sign-up."
              className="rounded-[6px] bg-accent px-2 py-1 text-xs font-bold text-accent-foreground disabled:opacity-50"
            >
              ✓ Approve (L1 + trades)
            </button>
          )}
          {[1, 2, 3].map((lvl) => (
            <button
              key={lvl}
              disabled={pending}
              onClick={() => setLevel(lvl)}
              className="rounded-[6px] border border-border-subtle px-2 py-1 text-xs font-semibold hover:border-accent hover:text-accent disabled:opacity-50"
            >
              L{lvl}
            </button>
          ))}
          <button
            disabled={pending}
            onClick={suspend}
            className="rounded-[6px] border border-danger/40 px-2 py-1 text-xs font-semibold text-danger disabled:opacity-50"
          >
            Suspend
          </button>
          <DeleteUserButton userId={provider.userId} name={provider.displayName || provider.user.name} enabled={canDelete} />
        </div>
      </td>

      <ImageLightbox images={docs} openIndex={lightboxIndex} onClose={() => setLightboxIndex(null)} onNavigate={setLightboxIndex} />
    </tr>
  );
}

function DocLink({ label, available, onClick }: { label: string; available: boolean; onClick: () => void }) {
  if (!available) {
    return <span className="text-text-dim">{label}</span>;
  }
  return (
    <button onClick={onClick} className="font-semibold text-secondary underline-offset-2 hover:underline">
      {label}
    </button>
  );
}
