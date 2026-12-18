import { prisma } from "@/lib/prisma";
import { currentMonthKey, resetLabel } from "@/lib/placesUsage";

// Address search for job addresses (Customer app "Post a job" and Admin > Post a job for a customer).
// Google Places (New) Autocomplete first, while this month's count is under our limit (a safety margin under Google's free
// monthly amount, so it never costs money). After that, and whenever Google fails, a free OpenStreetMap search (Photon) is
// used until Google's allowance renews on the 1st (Pacific time). The key stays on the server; the apps never see it.
//
// Google's free monthly amounts (Places API (New), checked December 2026; they can change): 10,000 Autocomplete requests
// and 10,000 Place Details Essentials requests. Every request we send is counted, sessions or not, so the count is never low.

export type AddressKind = "autocomplete" | "details";
export const GOOGLE_FREE_PER_MONTH: Record<AddressKind, number> = { autocomplete: 10000, details: 10000 };
const ENV_LIMIT: Record<AddressKind, string> = { autocomplete: "GOOGLE_AUTOCOMPLETE_MONTHLY_LIMIT", details: "GOOGLE_PLACE_DETAILS_MONTHLY_LIMIT" };

export function addressLimit(kind: AddressKind): number {
  const n = Number(process.env[ENV_LIMIT[kind]]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 9000;
}

export type AddressUsageView = { kind: AddressKind; used: number; limit: number; left: number; free: number; resetsOn: string };

export async function addressUsage(): Promise<AddressUsageView[]> {
  const month = currentMonthKey();
  const rows = await prisma.addressSearchUsage.findMany({ where: { month } }).catch(() => []);
  return (["autocomplete", "details"] as const).map((kind) => {
    const used = rows.find((r) => r.kind === kind)?.requests ?? 0;
    const limit = addressLimit(kind);
    return { kind, used, limit, left: Math.max(0, limit - used), free: GOOGLE_FREE_PER_MONTH[kind], resetsOn: resetLabel() };
  });
}

/** Counts one Google request; false (and nothing counted) once this month's limit is reached. */
async function takeGoogle(kind: AddressKind): Promise<boolean> {
  const month = currentMonthKey();
  try {
    const row = await prisma.addressSearchUsage.upsert({
      where: { month_kind: { month, kind } },
      update: { requests: { increment: 1 } },
      create: { month, kind, requests: 1 },
    });
    if (row.requests > addressLimit(kind)) {
      await prisma.addressSearchUsage.update({ where: { month_kind: { month, kind } }, data: { requests: { decrement: 1 } } }).catch(() => {});
      return false;
    }
    return true;
  } catch {
    return false; // cannot count -> do not spend
  }
}

const KEY = () => process.env.GOOGLE_PLACES_API_KEY?.trim() || "";

export type AddressSuggestion = { id: string; title: string; subtitle: string };
export type AddressPlace = { lat: number; lng: number; address: string; area: string | null };
export type Near = { lat: number; lng: number } | null;

// ─── Google ───
async function googleSuggest(q: string, session: string, country: string | null, near: Near): Promise<AddressSuggestion[] | null> {
  if (!KEY() || !(await takeGoogle("autocomplete"))) return null;
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY() },
      body: JSON.stringify({
        input: q,
        sessionToken: session,
        languageCode: "en",
        ...(country ? { includedRegionCodes: [country.toLowerCase()] } : {}),
        ...(near ? { locationBias: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 50000 } } } : {}),
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { suggestions?: { placePrediction?: { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } }[] };
    return (data.suggestions ?? [])
      .map((s) => s.placePrediction)
      .filter((p): p is NonNullable<typeof p> => Boolean(p?.placeId))
      .slice(0, 6)
      .map((p) => ({ id: `g:${p.placeId}`, title: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "", subtitle: p.structuredFormat?.secondaryText?.text ?? "" }));
  } catch {
    return null;
  }
}

async function googleDetails(placeId: string, session: string): Promise<AddressPlace | null> {
  if (!KEY() || !(await takeGoogle("details"))) return null;
  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(session)}&languageCode=en`, {
      // Essentials fields only (the cheapest Place Details tier).
      headers: { "X-Goog-Api-Key": KEY(), "X-Goog-FieldMask": "location,formattedAddress,addressComponents" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const p = (await res.json()) as { location?: { latitude: number; longitude: number }; formattedAddress?: string; addressComponents?: { longText: string; types: string[] }[] };
    if (!p.location) return null;
    const comp = (t: string) => p.addressComponents?.find((c) => c.types.includes(t))?.longText ?? null;
    const area = comp("neighborhood") ?? comp("sublocality_level_1") ?? comp("sublocality") ?? comp("locality");
    return { lat: p.location.latitude, lng: p.location.longitude, address: p.formattedAddress ?? "", area };
  } catch {
    return null;
  }
}

// ─── Free (OpenStreetMap via Photon) ───
type PhotonFeature = { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> };

async function freeSuggest(q: string, country: string | null, near: Near): Promise<AddressSuggestion[]> {
  const u = new URL("https://photon.komoot.io/api/");
  u.searchParams.set("q", q);
  u.searchParams.set("limit", "10");
  u.searchParams.set("lang", "en");
  if (near) {
    u.searchParams.set("lat", String(near.lat));
    u.searchParams.set("lon", String(near.lng));
  }
  try {
    const res = await fetch(u, { headers: { "User-Agent": "servigic-address-search/1.0" }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { features?: PhotonFeature[] };
    return (data.features ?? [])
      .filter((f) => !country || (f.properties.countrycode ?? "").toUpperCase() === country.toUpperCase())
      .slice(0, 6)
      .map((f) => {
        const p = f.properties;
        const [lng, lat] = f.geometry.coordinates;
        const title = [p.housenumber, p.name ?? p.street].filter(Boolean).join(" ") || p.district || p.city || "";
        const subtitle = [p.street && p.name ? p.street : null, p.district, p.city, p.state].filter(Boolean).join(", ");
        const area = p.district ?? p.locality ?? p.city ?? "";
        // The free search returns the position at once: it travels in the id, so picking it needs no second request.
        return { id: `f:${lat.toFixed(6)},${lng.toFixed(6)}|${encodeURIComponent([title, subtitle].filter(Boolean).join(", "))}|${encodeURIComponent(area)}`, title, subtitle };
      })
      .filter((s) => s.title);
  } catch {
    return [];
  }
}

function freeDetails(id: string): AddressPlace | null {
  const [pos, label, area] = id.slice(2).split("|");
  const [lat, lng] = (pos ?? "").split(",").map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, address: decodeURIComponent(label ?? ""), area: area ? decodeURIComponent(area) || null : null };
}

// ─── Public ───
export async function suggestAddresses(q: string, session: string, country: string | null, near: Near, opts: { freeOnly?: boolean } = {}): Promise<{ source: "google" | "free"; items: AddressSuggestion[] }> {
  // A Google suggestion is only useful if its position can still be looked up, so both counts must have room.
  const details = opts.freeOnly ? null : await prisma.addressSearchUsage.findUnique({ where: { month_kind: { month: currentMonthKey(), kind: "details" } } }).catch(() => null);
  const detailsRoom = !opts.freeOnly && (details?.requests ?? 0) < addressLimit("details");
  const google = detailsRoom ? await googleSuggest(q, session, country, near) : null;
  if (google) return { source: "google", items: google };
  return { source: "free", items: await freeSuggest(q, country, near) };
}

export async function addressDetails(id: string, session: string): Promise<AddressPlace | null> {
  if (id.startsWith("f:")) return freeDetails(id);
  if (id.startsWith("g:")) return googleDetails(id.slice(2), session);
  return null;
}
