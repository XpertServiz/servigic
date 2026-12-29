import { getHonestyConfig } from "@/lib/paymentCheck";
import { HonestyForm } from "./HonestyForm";

export const dynamic = "force-dynamic";

export default async function HonestyPage() {
  const cfg = await getHonestyConfig();
  return (
    <div>
      <h1 className="mb-1 font-display text-3xl font-bold">Honesty cards</h1>
      <p className="mb-6 max-w-3xl text-text-muted">
        Hadees cards shown on the payment screens (customer: &quot;How much did you pay?&quot;, pro: &quot;How much did you receive?&quot;). Urdu and English only. Changes reach the apps with the next booking refresh, no app update needed. Where the cards are off or not shown, the apps show: &quot;Please enter the exact amount. Honest records protect both of you.&quot;
      </p>
      <HonestyForm initial={cfg} />
    </div>
  );
}
