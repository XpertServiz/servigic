"use client";

import { useEffect, useRef, useState } from "react";

// Type a job address and pick it from the suggestions (Google while this month's free amount lasts, then a free map search;
// see src/lib/addressSearch.ts). Picking gives the full address and the map position.
export type PickedAddress = { lat: number; lng: number; address: string; area: string | null };
type Item = { id: string; title: string; subtitle: string };

const newSession = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export function AddressSearchBox({ country, near, onPick, className }: { country?: string; near?: { lat: number; lng: number } | null; onPick: (p: PickedAddress) => void; className?: string }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [source, setSource] = useState<"google" | "free">("google");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const session = useRef(newSession());

  useEffect(() => {
    const text = q.trim();
    if (text.length < 3) return; // the list is hidden below 3 letters (see `shown`)
    // Wait for a pause in typing: one request per pause, not one per letter.
    const t = setTimeout(async () => {
      const p = new URLSearchParams({ q: text, session: session.current });
      if (country) p.set("country", country);
      if (near) {
        p.set("lat", String(near.lat));
        p.set("lng", String(near.lng));
      }
      try {
        const res = await fetch(`/api/places/search?${p}`);
        const data = await res.json();
        setItems(data.items ?? []);
        setSource(data.source === "free" ? "free" : "google");
        setOpen(true);
      } catch {
        setItems([]);
      }
    }, 450);
    return () => clearTimeout(t);
    // near is compared by value: a new object with the same point must not search again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, country, near?.lat, near?.lng]);

  async function pick(item: Item) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/places/details?${new URLSearchParams({ id: item.id, session: session.current })}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Address not found");
      onPick(data.place);
      setQ([item.title, item.subtitle].filter(Boolean).join(", "));
      setOpen(false);
      session.current = newSession(); // the next search is a new session
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const shown = q.trim().length >= 3 ? items : [];
  return (
    <div className="relative">
      <input className={className} value={q} placeholder="Start typing the address, e.g. Block 13 Gulshan-e-Iqbal" onChange={(e) => setQ(e.target.value)} onFocus={() => items.length && setOpen(true)} />
      {open && shown.length > 0 && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-[10px] border border-border-subtle bg-bg-elevated shadow-lg">
          {shown.map((it) => (
            <button key={it.id} type="button" disabled={busy} onClick={() => pick(it)} className="block w-full border-b border-border-subtle px-4 py-2.5 text-left text-sm last:border-b-0 hover:bg-bg-elevated-2">
              <span className="font-semibold">{it.title}</span>
              {it.subtitle && <span className="block text-xs text-text-muted">{it.subtitle}</span>}
            </button>
          ))}
          <p className="px-4 py-1.5 text-right text-[11px] text-text-muted">{source === "google" ? "Powered by Google" : "© OpenStreetMap contributors"}</p>
        </div>
      )}
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
