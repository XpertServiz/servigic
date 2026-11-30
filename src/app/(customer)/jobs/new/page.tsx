import { prisma } from "@/lib/prisma";
import { getFeatureFlags } from "@/lib/featureFlags";
import { detectMarket } from "@/lib/geoDetect";
import { getLiveCities, centerOfCity } from "@/lib/liveCities";
import { LegalDisclaimer } from "@/components/ui/LegalDisclaimer";
import { PostJobForm } from "./PostJobForm";
import { auth } from "@/lib/auth";
import { onlyVisible, visibleTrades, visibleTradesForRequest } from "@/lib/visibleTrades";

export default async function PostJobPage() {
  const [allCategories, flags, market, session] = await Promise.all([
    prisma.serviceCategory.findMany({
      orderBy: { name: "asc" },
      include: { subServices: { where: { active: true } } },
    }),
    getFeatureFlags(),
    detectMarket(),
    auth(),
  ]);
  // Only the trades switched on for the customer's own city (or, without one, the visitor's country).
  const me = session ? await prisma.user.findUnique({ where: { id: session.user.id }, select: { city: true } }) : null;
  const categories = onlyVisible(allCategories, me?.city ? await visibleTrades(null, me.city) : await visibleTradesForRequest());
  const cities = await getLiveCities(market.country);

  return (
    <div className="max-w-2xl">
      <h1 className="mb-1 font-display text-3xl font-bold">Post a Job</h1>
      <p className="mb-8 text-text-muted">30 seconds. Your exact address stays hidden until you pay.</p>
      <PostJobForm categories={categories} aiTriageEnabled={flags.aiJobTriage} cities={cities.map((c) => ({ name: c, ...centerOfCity(c) }))} />
      {market.legalDisclaimer && <LegalDisclaimer text={market.legalDisclaimer} className="mt-6" />}
    </div>
  );
}
