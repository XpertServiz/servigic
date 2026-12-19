import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/requireRole";
import { adminAction, ClaimError, PAY_DECISIONS } from "@/lib/guarantee";

// Admin: reassign / reject / close a guarantee claim, and record who paid a reassigned pro (record only, no wallet entry).
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("REASSIGN"), providerId: z.string().min(1) }),
  z.object({ action: z.literal("REJECT"), reason: z.string().trim().min(3, "Give a reason").max(300) }),
  z.object({ action: z.literal("CLOSE") }),
  z.object({
    action: z.literal("RECORD"),
    payDecision: z.enum(PAY_DECISIONS).nullable().optional(),
    payAmountPKR: z.number().int().min(0).max(10000000).nullable().optional(),
    adminNote: z.string().trim().max(1000).nullable().optional(),
  }),
]);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("ADMIN", "SUPPORT");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  // Only an ADMIN records money decisions.
  if (parsed.data.action === "RECORD" && parsed.data.payDecision !== undefined && auth.session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Only an admin can record who paid" }, { status: 403 });
  }
  try {
    const claim = await adminAction(id, parsed.data);
    return NextResponse.json({ ok: true, status: claim.status });
  } catch (e) {
    if (e instanceof ClaimError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
