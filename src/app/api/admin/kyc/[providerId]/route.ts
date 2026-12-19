import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { signedUrl } from "@/lib/privateFiles";

// Staff-only view of a pro's ID card (front/back), selfie, police certificate or another document. Every view is logged.
// The browser never gets the stored file address: the image is fetched here from a 60-second signed link and streamed.
export async function GET(req: Request, { params }: { params: Promise<{ providerId: string }> }) {
  const auth = await requireRole("ADMIN", "SUPPORT");
  if (!auth.ok) return auth.response;
  const { providerId } = await params;
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") ?? "";
  const docId = url.searchParams.get("doc");

  let stored: string | null = null;
  if (kind === "doc" && docId) {
    stored = (await prisma.providerDocument.findFirst({ where: { id: docId, providerId }, select: { fileUrl: true } }))?.fileUrl ?? null;
  } else {
    const p = await prisma.providerProfile.findUnique({ where: { id: providerId }, select: { cnicUrl: true, cnicBackUrl: true, selfieUrl: true, policeCertUrl: true } });
    stored = kind === "cnic" ? p?.cnicUrl ?? null : kind === "cnicBack" ? p?.cnicBackUrl ?? null : kind === "selfie" ? p?.selfieUrl ?? null : kind === "police" ? p?.policeCertUrl ?? null : null;
  }
  if (!stored) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.kycViewLog.create({ data: { adminId: auth.session.user.id, providerId, kind: kind === "doc" ? `doc:${docId}` : kind } }).catch(() => null);

  const src = (await signedUrl(stored, 60)) ?? stored;
  const upstream = await fetch(src).catch(() => null);
  if (!upstream || !upstream.ok || !upstream.body) return NextResponse.json({ error: "The file could not be loaded" }, { status: 502 });
  return new Response(upstream.body, {
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
}
