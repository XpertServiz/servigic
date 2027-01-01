import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { encodeGeohash } from "@/lib/geo";
import { getMarkets, nearestMarketCity } from "@/lib/marketConfig";

// Where the pro is right now. Sent by the Pro app every few minutes while he is online; job matching uses it together with
// his saved work location (see proServesJob). Ignored while he is offline, and cleared when he goes offline.
const schema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

export async function POST(req: Request) {
  const auth = await requireRole("PROVIDER");
  if (!auth.ok) return auth.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid location" }, { status: 400 });
  const { lat, lng } = parsed.data;
  const res = await prisma.providerProfile.updateMany({
    where: { userId: auth.session.user.id, isOnline: true },
    data: { liveLat: lat, liveLng: lng, liveAt: new Date() },
  });

  // A pro who has not saved a work location yet: where he actually is decides his city (not the city guessed at signup, nor the
  // address on his ID card), and becomes his starting work location, so job alerts reach him. He can move it in Profile.
  if (res.count > 0) {
    const profile = await prisma.providerProfile.findUnique({ where: { userId: auth.session.user.id }, select: { id: true, baseLat: true, baseLng: true } });
    if (profile && (profile.baseLat == null || profile.baseLng == null)) {
      const near = nearestMarketCity(await getMarkets(), { lat, lng });
      if (near) {
        await prisma.$transaction([
          prisma.providerProfile.update({ where: { id: profile.id }, data: { baseLat: lat, baseLng: lng, geohash: encodeGeohash(lat, lng) } }),
          prisma.user.update({ where: { id: auth.session.user.id }, data: { city: near.city } }),
        ]).catch((e) => console.error("[location] base", e));
      }
    }
  }
  return NextResponse.json({ ok: res.count > 0 });
}
