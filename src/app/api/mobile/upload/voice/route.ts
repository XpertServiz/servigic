import { NextResponse } from "next/server";
import { requireRole } from "@/lib/requireRole";
import { checkRateLimit } from "@/lib/rateLimit";
import { looksLikeM4a, uploadPrivate, VOICE_MAX_BYTES } from "@/lib/privateFiles";

// Voice note from the Customer app (Post Job "Tap and speak", or a guarantee claim) or the Pro app (a note with a bid). m4a/AAC only, max ~1 MB, stored privately.
// Returns the stored address; the job/claim keeps it and readers only ever get a signed, expiring link.
const TYPES = ["audio/m4a", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/mpeg4-generic", "video/mp4"];

export async function POST(req: Request) {
  const auth = await requireRole("CUSTOMER", "PROVIDER");
  if (!auth.ok) return auth.response;
  const hit = await checkRateLimit(`voice:${auth.session.user.id}`, 30, 3600);
  if (!hit.ok) return NextResponse.json({ error: "Too many voice notes. Please try again later." }, { status: 429 });

  const form = (await req.formData().catch(() => null)) as unknown as { get(key: string): File | null } | null;
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file provided" }, { status: 400 });
  if (file.size === 0 || file.size > VOICE_MAX_BYTES) {
    return NextResponse.json({ error: "The voice note is too long. Please keep it under 60 seconds.", code: "VOICE_TOO_LARGE" }, { status: 413 });
  }
  if (file.type && !TYPES.includes(file.type.toLowerCase())) {
    return NextResponse.json({ error: "Unsupported audio format", code: "VOICE_TYPE" }, { status: 415 });
  }
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!looksLikeM4a(head)) return NextResponse.json({ error: "Unsupported audio format", code: "VOICE_TYPE" }, { status: 415 });

  const named = new File([file], `voice-${Date.now()}.m4a`, { type: "audio/mp4" });
  try {
    const url = await uploadPrivate(named);
    return NextResponse.json({ url });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed" }, { status: 502 });
  }
}
