import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/requireRole";
import { ClaimError, claimView, createClaim } from "@/lib/guarantee";
import { isOurFile, toPrivate } from "@/lib/privateFiles";

// Customer: "Masla dobara aa gaya" on a completed job (Servigic Guarantee, see lib/guarantee.ts).
const schema = z
  .object({
    note: z.string().trim().max(600).default(""),
    photos: z.array(z.string().url()).max(3).default([]),
    voiceUrl: z.string().url().optional(),
    voiceSeconds: z.number().int().min(1).max(60).optional(),
  })
  .refine((d) => d.note.length >= 5 || d.photos.length > 0 || d.voiceUrl, { message: "Tell us what came back: a short note, a photo or a voice note." });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("CUSTOMER");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const d = parsed.data;
  // Claim photos are moved into private storage before the claim is saved (the claim keeps the private addresses).
  const photos = await toPrivate(d.photos.filter(isOurFile), "claims");
  const voiceUrl = isOurFile(d.voiceUrl) ? d.voiceUrl : null;
  try {
    const claim = await createClaim(id, auth.session.user.id, { note: d.note, photos, voiceUrl, voiceSeconds: voiceUrl ? (d.voiceSeconds ?? null) : null });
    return NextResponse.json({ claim: await claimView(claim) });
  } catch (e) {
    if (e instanceof ClaimError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
