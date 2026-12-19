import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { ClaimError, claimView, customerAction, proAction } from "@/lib/guarantee";

// One guarantee claim, for the customer or the pro who must do the rework.
async function load(claimId: string, userId: string) {
  const claim = await prisma.guaranteeClaim.findUnique({
    where: { id: claimId },
    include: { booking: { include: { job: true, customer: { select: { name: true, phone: true } } } } },
  });
  if (!claim) return null;
  const me = await prisma.providerProfile.findUnique({ where: { userId }, select: { id: true } });
  const isCustomer = claim.customerId === userId;
  const isPro = Boolean(me && claim.assignedProviderId === me.id);
  return isCustomer || isPro ? { claim, isCustomer, isPro } : null;
}

export async function GET(_req: Request, { params }: { params: Promise<{ claimId: string }> }) {
  const auth = await requireRole("CUSTOMER", "PROVIDER");
  if (!auth.ok) return auth.response;
  const { claimId } = await params;
  const found = await load(claimId, auth.session.user.id);
  if (!found) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { claim, isPro } = found;
  const job = claim.booking.job;
  // The pro gets the address and the customer's number once he has the rework (accepted, or assigned by an admin).
  const unlocked = isPro && ["pro_accepted", "reassigned", "rework_done"].includes(claim.status);
  return NextResponse.json({
    claim: await claimView(claim),
    job: {
      bookingId: claim.bookingId,
      title: job.title,
      description: job.description,
      areaLabel: job.areaLabel,
      originalPricePKR: claim.booking.totalPKR,
      exactAddress: unlocked ? job.exactAddress : null,
      lat: unlocked ? job.lat : null,
      lng: unlocked ? job.lng : null,
      customerName: unlocked ? claim.booking.customer.name : null,
      customerPhone: unlocked ? claim.booking.customer.phone : null,
    },
    role: isPro ? "pro" : "customer",
  });
}

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ACCEPT") }),
  z.object({ action: z.literal("DECLINE"), reason: z.string().trim().max(300).optional() }),
  z.object({ action: z.literal("PARTS"), partsPKR: z.number().int().min(1).max(10000000), partsNote: z.string().trim().max(300).optional() }),
  z.object({ action: z.literal("DONE") }),
  z.object({ action: z.enum(["PARTS_APPROVE", "PARTS_DECLINE", "CONFIRM_FIXED", "NOT_FIXED"]) }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ claimId: string }> }) {
  const auth = await requireRole("CUSTOMER", "PROVIDER");
  if (!auth.ok) return auth.response;
  const { claimId } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const d = parsed.data;
  try {
    const updated =
      d.action === "PARTS_APPROVE" || d.action === "PARTS_DECLINE" || d.action === "CONFIRM_FIXED" || d.action === "NOT_FIXED"
        ? await customerAction(claimId, auth.session.user.id, { action: d.action })
        : await proAction(claimId, auth.session.user.id, d as Parameters<typeof proAction>[2]);
    return NextResponse.json({ claim: await claimView(updated) });
  } catch (e) {
    if (e instanceof ClaimError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
