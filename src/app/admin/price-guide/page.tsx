import { prisma } from "@/lib/prisma";
import { priceGuideMinJobs, priceGuideOn } from "@/lib/features";
import { PriceGuideEditor, type GuideRow } from "./PriceGuideEditor";

export const dynamic = "force-dynamic";

// Fair price guide editor: one row per category and sub-service for the chosen city.
export default async function PriceGuidePage({ searchParams }: { searchParams: Promise<{ city?: string }> }) {
  const sp = await searchParams;
  const [categories, cityRows] = await Promise.all([
    prisma.serviceCategory.findMany({ orderBy: { name: "asc" }, include: { subServices: { where: { active: true }, orderBy: { name: "asc" } } } }),
    prisma.market.findMany({ select: { cities: true } }),
  ]);
  const cities = [...new Set(cityRows.flatMap((m) => m.cities))].sort();
  const city = sp.city && sp.city.length > 1 ? sp.city : cities.includes("Karachi") ? "Karachi" : cities[0] ?? "Karachi";
  const items = await prisma.priceGuideItem.findMany({ where: { city } });
  const find = (categoryId: string, subServiceId: string) => items.find((i) => i.categoryId === categoryId && i.subServiceId === subServiceId);

  const rows: GuideRow[] = categories.flatMap((c) =>
    [{ id: "", name: "" }, ...c.subServices].map((s) => {
      const it = find(c.id, s.id);
      return {
        categoryId: c.id,
        subServiceId: s.id,
        label: s.id ? s.name : `${c.icon} ${c.name} (whole category)`,
        isCategory: !s.id,
        mode: (it?.mode as GuideRow["mode"]) ?? "AUTO",
        manualMinPKR: it?.manualMinPKR ?? null,
        manualMaxPKR: it?.manualMaxPKR ?? null,
        autoMinPKR: it?.autoMinPKR ?? null,
        autoMaxPKR: it?.autoMaxPKR ?? null,
        autoSample: it?.autoSample ?? 0,
      };
    }),
  );

  return (
    <div>
      <h1 className="mb-1 font-display text-3xl font-bold">Fair price guide</h1>
      <p className="mb-2 max-w-3xl text-text-muted">
        The usual price range customers see on Post Job and pros see on Make Offer (&ldquo;{city} mein aam qeemat: Rs 800 - 1,500&rdquo;). A guide only: offers are never blocked.
        <b> Manual</b> shows your range. <b>Automatic</b> shows the 25th-75th percentile of completed jobs in the last 90 days once there are {priceGuideMinJobs()} of them (recalculated
        every night); until then your manual range is shown if you entered one. <b>Hidden</b> shows nothing. A sub-service without its own range uses the category&apos;s.
      </p>
      {!priceGuideOn() && <p className="mb-4 rounded-[10px] border border-danger/30 bg-danger/10 p-3 text-sm text-danger">FEATURE_PRICE_GUIDE is off: nothing is shown in the apps yet.</p>}
      <PriceGuideEditor key={city} city={city} cities={cities} rows={rows} minJobs={priceGuideMinJobs()} />
    </div>
  );
}
