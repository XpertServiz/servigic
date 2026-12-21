import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ProviderProfileForm } from "./ProviderProfileForm";
import { signedUrl } from "@/lib/privateFiles";
import { visibleTrades } from "@/lib/visibleTrades";
import { detectVisitorMarket } from "@/lib/geoDetect";
import { profileFor } from "@/lib/countryProfile";
import { getLocale } from "next-intl/server";

export default async function ProviderProfilePage() {
  const session = await auth();
  const stored = await prisma.providerProfile.findUnique({ where: { userId: session!.user.id } });
  // ID images are private files: the form gets expiring links to show them (saving the form ignores those links).
  const sign = async (u: string | null) => (u ? ((await signedUrl(u)) ?? u) : u);
  const profile = stored
    ? { ...stored, cnicUrl: await sign(stored.cnicUrl), cnicBackUrl: await sign(stored.cnicBackUrl), policeCertUrl: await sign(stored.policeCertUrl) }
    : null;
  // The ID document named in the form and the payout methods offered follow the pro's country.
  const vm = await detectVisitorMarket(await getLocale());
  const me = await prisma.user.findUnique({ where: { id: session!.user.id }, select: { city: true } });
  const visible = await visibleTrades(vm.country, me?.city);
  const idLabel = profileFor(vm.country).idDoc.en;

  return (
    <div className="max-w-2xl">
      <h1 className="mb-1 font-display text-3xl font-bold">Profile &amp; Verification</h1>
      <p className="mb-8 text-text-muted">
        Complete your profile and upload documents to unlock bidding. Verification levels: Level 1 (admin-approved) →
        Level 2 (Verified Pro) → Level 3 (Gold Ustad, 10 jobs at 4.5★+).
      </p>
      <ProviderProfileForm initial={profile} idLabel={idLabel} country={vm.country} allowedTrades={visible ? [...visible] : null} />
    </div>
  );
}
