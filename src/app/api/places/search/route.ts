import { NextResponse } from "next/server";
import { requireRole } from "@/lib/requireRole";
import { checkRateLimit } from "@/lib/rateLimit";
import { suggestAddresses } from "@/lib/addressSearch";

// Address suggestions while typing a job address (Customer app, Admin > Post a job for a customer).
// GET ?q=&session=&country=PK&lat=&lng=   (session = one id per address search, from the first letter to the pick)
export async function GET(req: Request) {
  const auth = await requireRole("CUSTOMER", "ADMIN", "SUPPORT");
  if (!auth.ok) return auth.response;
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const session = (url.searchParams.get("session") ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "nosession";
  const country = (url.searchParams.get("country") ?? "").toUpperCase().slice(0, 2) || null;
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  const near = url.searchParams.has("lat") && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  if (q.length < 3) return NextResponse.json({ source: "free", items: [] });

  // One person cannot use up the month's free Google searches: past this, they get the free search for the hour.
  const rl = await checkRateLimit(`addr:${auth.session.user.id}`, 120, 3600);
  return NextResponse.json(await suggestAddresses(q, session, country, near, { freeOnly: !rl.ok }));
}
