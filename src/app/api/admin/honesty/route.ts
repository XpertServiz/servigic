import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";

// Admin > Honesty cards: the hadees cards' text, references and on/off switch (the apps read them with each booking).
const card = z.object({ ur: z.string().trim().min(1).max(1000), refUr: z.string().trim().min(1).max(200), en: z.string().trim().min(1).max(1000), refEn: z.string().trim().min(1).max(200) });
const schema = z.object({ enabled: z.boolean(), cardA: card, cardB: card });

export async function PUT(req: Request) {
  const auth = await requireRole("ADMIN");
  if (!auth.ok) return auth.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  await prisma.siteSettings.upsert({ where: { id: "singleton" }, update: { honestyCards: parsed.data }, create: { id: "singleton", honestyCards: parsed.data } });
  return NextResponse.json({ ok: true });
}
