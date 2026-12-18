import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";

// Admin settles a visit charge record, usually a dispute after calling both sides. Records only: no money moves here.
const schema = z.object({ status: z.enum(["PAID", "WAIVED", "DISPUTED", "OWED"]), adminNote: z.string().trim().max(500).optional() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("ADMIN");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const v = await prisma.visitCharge.findUnique({ where: { id } });
  if (!v) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (v.status === "ASKED" || v.status === "FREE") return NextResponse.json({ error: "Nothing to settle on this record." }, { status: 400 });
  const updated = await prisma.visitCharge.update({ where: { id }, data: { status: parsed.data.status, adminNote: parsed.data.adminNote || null, confirmedAt: new Date() } });
  return NextResponse.json({ ok: true, visit: updated });
}
