"use client";

import { useEffect, useMemo, useRef, useState } from "react";

// Phone search for the Leads table. Matches however the number is typed: "0345 123", "+92345123", "92345123", "345123"
// all find +923451234567. Suggestions appear while typing; tick one or several, or "Select all matches".
export interface PhoneLead {
  id: string;
  phone: string;
  businessName: string;
  status: string;
}

const digits = (s: string) => s.replace(/\D/g, "");

/** The typed number as international digits where possible: 0345... -> 92345..., 345... -> 92345..., 92... stays. */
export function phoneNeedles(query: string): string[] {
  const d = digits(query);
  if (!d) return [];
  const out = new Set<string>([d]);
  if (d.startsWith("00")) out.add(d.slice(2));
  else if (d.startsWith("0")) out.add(`92${d.slice(1)}`);
  else if (d.startsWith("3")) out.add(`92${d}`);
  return [...out];
}

/** True when the lead's number contains what was typed (in any of the forms above), or the name contains typed letters. */
export function leadMatches(lead: Pick<PhoneLead, "phone" | "businessName">, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const needles = phoneNeedles(q);
  if (needles.length > 0) {
    const p = digits(lead.phone);
    return needles.some((n) => p.includes(n));
  }
  return lead.businessName.toLowerCase().includes(q.toLowerCase());
}

export function PhoneSearch({
  leads,
  query,
  onQuery,
  selected,
  onToggle,
  onSelectMany,
}: {
  leads: PhoneLead[];
  query: string;
  onQuery: (q: string) => void;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onSelectMany: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const matches = useMemo(() => (query.trim() ? leads.filter((l) => leadMatches(l, query)) : []), [leads, query]);
  const shown = matches.slice(0, 30);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div ref={box} className="relative w-full sm:w-72">
      <label className="mb-1 block text-xs font-semibold text-text-muted">Search number or name</label>
      <div className="flex items-center gap-1 rounded-[8px] border border-border-subtle bg-bg-elevated-2 px-3 focus-within:border-accent">
        <span className="text-text-muted">🔎</span>
        <input
          value={query}
          onChange={(e) => {
            onQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            // Enter on a single match ticks it.
            if (e.key === "Enter" && matches.length === 1) {
              e.preventDefault();
              onToggle(matches[0].id);
            }
          }}
          placeholder="e.g. 0345 or 03451234567"
          inputMode="tel"
          className="w-full bg-transparent py-2 text-sm outline-none"
        />
        {query && (
          <button type="button" onClick={() => onQuery("")} className="text-xs text-text-muted hover:text-text" aria-label="Clear search">
            ✕
          </button>
        )}
      </div>

      {open && query.trim() && (
        <div className="absolute z-30 mt-1 max-h-96 w-[min(28rem,90vw)] overflow-y-auto rounded-[10px] border border-border-subtle bg-bg-elevated shadow-xl">
          <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2 text-xs text-text-muted">
            <span>
              {matches.length} match{matches.length === 1 ? "" : "es"}
              {matches.length > shown.length ? ` (showing ${shown.length})` : ""}
            </span>
            {matches.length > 0 && (
              <button type="button" className="font-semibold text-accent" onClick={() => onSelectMany(matches.map((m) => m.id))}>
                Select all {matches.length}
              </button>
            )}
          </div>
          {shown.map((l) => (
            <label key={l.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-bg-elevated-2">
              <input type="checkbox" checked={selected.has(l.id)} onChange={() => onToggle(l.id)} />
              <span className="font-mono">{l.phone}</span>
              <span className="flex-1 truncate text-text-muted">{l.businessName}</span>
              <span className="rounded-full border border-border-subtle px-2 py-0.5 text-[10px]">{l.status}</span>
            </label>
          ))}
          {matches.length === 0 && <p className="px-3 py-3 text-sm text-text-muted">No lead with that number.</p>}
        </div>
      )}
    </div>
  );
}
