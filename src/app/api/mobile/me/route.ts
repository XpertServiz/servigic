import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { ensureAccountCity } from "@/lib/userCountry";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";

export async function GET() {
  const auth = await requireRole("CUSTOMER", "PROVIDER", "ADMIN");
  if (!auth.ok) return auth.response;
  // The account's own country decides currency and documents (not the connection): fill or fix a missing / foreign city.
  if (auth.session.user.role !== "ADMIN") {
    const h = await headers();
    await ensureAccountCity(auth.session.user.id, h.get("x-vercel-ip-country") || h.get("cf-ipcountry")).catch(() => null);
  }

  const user = await prisma.user.findUnique({
    where: { id: auth.session.user.id },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      role: true,
      city: true,
      language: true,
      phoneVerified: true,
      providerProfile: true,
    },
  });

  if (!user) return NextResponse.json({ user });
  // The apps call Roman Urdu "ur-Latn". The ID number read off the card is never sent back (admins see it in the review screen).
  const profile = user.providerProfile ? { ...user.providerProfile, cnicOcr: maskOcr(user.providerProfile.cnicOcr) } : null;
  return NextResponse.json({ user: { ...user, language: toAppLang(user.language), providerProfile: profile } });
}

const toAppLang = (l: string) => (l === "ur_Latn" ? "ur-Latn" : l);
function maskOcr(ocr: unknown) {
  if (!ocr || typeof ocr !== "object") return ocr ?? null;
  const o = ocr as Record<string, unknown>;
  const id = typeof o.idNumber === "string" ? o.idNumber : null;
  return { ...o, idNumber: id ? id.replace(/\d(?=(?:\D*\d){4})/g, "•") : null, rawLines: undefined };
}

// Must match the Prisma `Language` enum and mobile/apps/*/src/lib/i18n/languages.ts.
const MOBILE_LANGUAGES = ["en", "ur", "ar", "de", "fr", "pl", "hi", "es", "ur-Latn"] as const;
const patchSchema = z.object({ language: z.enum(MOBILE_LANGUAGES) });

// Persists the chosen app language against the account (not just the device)
// so it follows the user across reinstalls and phones.
export async function PATCH(req: Request) {
  const auth = await requireRole("CUSTOMER", "PROVIDER", "ADMIN");
  if (!auth.ok) return auth.response;

  const parsed = patchSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Unsupported language" }, { status: 400 });

  const user = await prisma.user.update({
    where: { id: auth.session.user.id },
    data: { language: parsed.data.language === "ur-Latn" ? "ur_Latn" : parsed.data.language },
    select: { language: true },
  });
  return NextResponse.json({ language: toAppLang(user.language) });
}
