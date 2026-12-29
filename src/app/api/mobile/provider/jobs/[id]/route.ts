import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { firstNameOnly, distanceBand } from "@/lib/anon";
import { haversineKm } from "@/lib/geo";
import { headers } from "next/headers";
import { getMarkets } from "@/lib/marketConfig";
import { proServesJob, radiusLimitsFor } from "@/lib/dispatch";
import { getTxCurrencyForCity } from "@/lib/txCurrency";
import { priceGuideFor } from "@/lib/priceGuide";
import { fairPriceFor } from "@/lib/fairPrice";
import { jobExtras } from "@/lib/jobView";
import { categoryVisitMax, typicalVisitCharge, visitRangeFor } from "@/lib/visitCharge";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("PROVIDER");
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const [job, profile] = await Promise.all([
    prisma.job.findUnique({ where: { id }, include: { category: true, customer: { select: { name: true } } } }),
    prisma.providerProfile.findUnique({ where: { userId: auth.session.user.id } }),
  ]);
  if (!job || !profile) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const myBid = await prisma.bid.findUnique({ where: { jobId_providerId: { jobId: job.id, providerId: profile.id } } });
  if (!myBid) {
    const [markets, settings, proUser, reqHeaders] = await Promise.all([
      getMarkets(),
      prisma.siteSettings.findUnique({ where: { id: "singleton" } }),
      prisma.user.findUnique({ where: { id: auth.session.user.id }, select: { city: true } }),
      headers(),
    ]);
    const verdict = proServesJob({
      provider: profile,
      userCity: proUser?.city,
      job,
      trade: job.category.trade,
      markets,
      limits: radiusLimitsFor(settings, markets, job.city),
      requestCountry: reqHeaders.get("x-vercel-ip-country") || reqHeaders.get("cf-ipcountry"),
    });
    if (!verdict.ok) return NextResponse.json({ error: verdict.message, code: "OUT_OF_AREA" }, { status: 404 });
  }

  // Once a bid is accepted, the job detail screen is a dead end — the pro
  // needs the booking (contact, map, message thread, status buttons)
  // instead, so hand back its id for the mobile app to redirect to.
  const booking = myBid ? await prisma.booking.findUnique({ where: { bidId: myBid.id }, select: { id: true } }) : null;

  const distance =
    profile.baseLat && profile.baseLng ? distanceBand(haversineKm(job.lat, job.lng, profile.baseLat, profile.baseLng)) : "—";

  return NextResponse.json({
    job: {
      id: job.id,
      title: job.title,
      description: job.description,
      photos: job.photos,
      videoUrl: job.videoUrl,
      status: job.status,
      areaLabel: job.areaLabel,
      categoryName: job.category.name,
      categoryTrade: job.category.trade,
      urgency: job.urgency,
      scheduledAt: job.scheduledAt,
      scheduledWindowMins: job.scheduledWindowMins,
      categoryIcon: job.category.icon,
      customerFirstName: firstNameOnly(job.customer.name),
      distanceBand: distance,
      // The price the customer offers (in his own currency) and that currency, so the pro can accept it or answer with his own.
      budgetPKR: job.budgetPKR,
      currency: await getTxCurrencyForCity(job.city),
      guide: await priceGuideFor(job.categoryId, job.city).catch(() => null),
      // Fair price guide (FEATURE_PRICE_GUIDE): the usual range here. A guide only, never a limit.
      fairPrice: await fairPriceFor(job.categoryId, job.subServiceId, job.city).catch(() => null),
      ...(await jobExtras(job)),
      // Visit charge for the bid: the allowed range here, the usual charge for this service and city (null = not enough
      // bids yet) and how far the job is from the pro's base, so he can price the trip.
      visit: {
        ...visitRangeFor(await getMarkets(), job, await categoryVisitMax(job.categoryId)),
        typical: await typicalVisitCharge(job.categoryId, job.city),
        distanceKm: profile.baseLat && profile.baseLng ? Math.round(haversineKm(job.lat, job.lng, profile.baseLat, profile.baseLng) * 10) / 10 : null,
      },
    },
    myBid,
    // On another job right now: the bid screen offers later arrival times and the customer sees he is finishing one first.
    afterCurrentJob: Boolean(await prisma.booking.findFirst({ where: { providerUserId: auth.session.user.id, status: { in: ["ON_MY_WAY", "ARRIVED", "WORKING"] } }, select: { id: true } })),
    bookingId: booking?.id ?? null,
    verificationLevel: profile.verificationLevel,
  });
}
