// Admin notes on a lead ("called, said call back after Eid", "has 2 helpers"...). Saved as LeadActivity rows (kind NOTE),
// so they keep who wrote them and when, and also show in the Pro Leads activity log. Lead.notes is not used: the Google
// import keeps the business address there.
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { logLeadActivity } from "@/lib/leads";

const schema = z.object({ note: z.string().trim().min(1).max(2000) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("ADMIN");
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Type a note first" }, { status: 400 });

  const lead = await prisma.lead.findUnique({ where: { id }, select: { id: true } });
  if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  const adminName = auth.session.user.name ?? null;
  await logLeadActivity(id, { adminId: auth.session.user.id, adminName, kind: "NOTE", note: parsed.data.note });
  return NextResponse.json({ note: { note: parsed.data.note, adminName, createdAt: new Date().toISOString() } });
}
