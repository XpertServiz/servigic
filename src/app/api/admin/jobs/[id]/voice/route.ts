import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";

// Admin: hide a job's voice note (phone number / address in it) or bring back one a pro reported by mistake.
const schema = z.object({ action: z.enum(["remove", "restore"]) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("ADMIN", "SUPPORT");
  if (!auth.ok) return auth.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const { id } = await params;
  const job = await prisma.job.findUnique({ where: { id }, select: { voiceNoteUrl: true } });
  if (!job?.voiceNoteUrl) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.job.update({
    where: { id },
    data: parsed.data.action === "restore" ? { voiceNoteRemovedAt: null, voiceNoteReportedBy: null } : { voiceNoteRemovedAt: new Date(), voiceNoteReportedBy: `admin:${auth.session.user.id}` },
  });
  return NextResponse.json({ ok: true });
}
