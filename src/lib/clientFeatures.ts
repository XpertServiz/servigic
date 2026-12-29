// What the calling app understands. New app builds send "X-Servigic-Features: pav,bidvoice"; older builds send nothing, so the
// server leaves out what they cannot show (a "price after visit" bid has pricePKR 0, which Customer 53 would show as "PKR 0").
//   pav       "Price after visit" bids and bookings (Customer 54+)
//   bidvoice  the pro's voice note on a bid (Customer 54+)
export type ClientFeature = "pav" | "bidvoice";

export function clientSupports(req: Request, feature: ClientFeature): boolean {
  const raw = req.headers.get("x-servigic-features") ?? "";
  return raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .includes(feature);
}
