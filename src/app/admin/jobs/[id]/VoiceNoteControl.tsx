"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

// Hide / restore a job's voice note (a pro reports a phone number or address in it; admins can undo a wrong report).
export function VoiceNoteControl({ jobId, removed }: { jobId: string; removed: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function run(action: "remove" | "restore") {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/jobs/${jobId}/voice`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Failed");
      toast.success(action === "restore" ? "Voice note shown to pros again" : "Voice note hidden");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return removed ? (
    <button disabled={busy} onClick={() => run("restore")} className="mt-2 rounded-[10px] border border-border-subtle px-3 py-1.5 text-xs font-bold">
      Restore (report was wrong)
    </button>
  ) : (
    <button disabled={busy} onClick={() => run("remove")} className="mt-2 rounded-[10px] border border-danger/40 px-3 py-1.5 text-xs font-bold text-danger">
      Hide (phone number / address in it)
    </button>
  );
}
