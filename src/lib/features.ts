import { whatsappDigits } from "@/lib/phone";

// On/off switches for the Guarantee, Verified badges, Fair price guide and WhatsApp booking (Vercel environment variables).
// Each is on only when its variable is exactly "true", so a missing variable keeps the feature dark.
const on = (name: string) => process.env[name]?.trim().toLowerCase() === "true";
const int = (name: string, fallback: number, min: number, max: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : fallback;
};

export const guaranteeOn = () => on("FEATURE_GUARANTEE");
export const guaranteeDays = () => int("GUARANTEE_DAYS", 7, 1, 90);
export const guaranteeProHours = () => int("GUARANTEE_PRO_RESPONSE_HOURS", 24, 1, 168);
export const proVerificationOn = () => on("FEATURE_PRO_VERIFICATION");
export const priceGuideOn = () => on("FEATURE_PRICE_GUIDE");
export const priceGuideMinJobs = () => int("PRICE_GUIDE_MIN_JOBS", 20, 3, 10000);
export const whatsappBookingOn = () => on("FEATURE_WHATSAPP_BOOKING");
export const voiceProblemOn = () => on("FEATURE_VOICE_PROBLEM");
export const romanUrduOn = () => on("FEATURE_ROMAN_URDU");
export const urgentBookingOn = () => on("FEATURE_URGENT_BOOKING");
export const urgentNoOfferMin = () => int("URGENT_NO_OFFER_MIN", 10, 1, 240);

/** The WhatsApp booking number as digits for wa.me (WHATSAPP_BUSINESS_NUMBER), or null when the feature is off or no number is set. */
export function whatsappBookingNumber(): string | null {
  if (!whatsappBookingOn()) return null;
  return whatsappDigits(process.env.WHATSAPP_BUSINESS_NUMBER) || null;
}

/** What the apps need to know (sent in /api/mobile/config). */
export function featureSnapshot() {
  return {
    guarantee: guaranteeOn() ? { days: guaranteeDays(), proHours: guaranteeProHours() } : null,
    verifiedBadges: proVerificationOn(),
    priceGuide: priceGuideOn(),
    whatsappBooking: whatsappBookingNumber(),
    voiceProblem: voiceProblemOn(),
    romanUrdu: romanUrduOn(),
    urgentBooking: urgentBookingOn(),
  };
}
