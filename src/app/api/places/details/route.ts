import { NextResponse } from "next/server";
import { requireRole } from "@/lib/requireRole";
import { addressDetails } from "@/lib/addressSearch";

// The map position and full address of a picked suggestion. GET ?id=&session=
export async function GET(req: Request) {
  const auth = await requireRole("CUSTOMER", "ADMIN", "SUPPORT");
  if (!auth.ok) return auth.response;
  const url = new URL(req.url);
  const id = (url.searchParams.get("id") ?? "").slice(0, 600);
  const session = (url.searchParams.get("session") ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "nosession";
  const place = id ? await addressDetails(id, session) : null;
  if (!place) return NextResponse.json({ error: "This address could not be found. Please type it and place the pin on the map yourself." }, { status: 404 });
  return NextResponse.json({ place });
}
