import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { guaranteeOn } from "@/lib/features";

// Pro: guarantee reworks assigned to me that are not finished (the Pro app shows them as cards on the home screen).
export async function GET() {
  const auth = await requireRole("PROVIDER");
  if (!auth.ok) return auth.response;
  if (!guaranteeOn()) return NextResponse.json({ claims: [] });
  const me = await prisma.providerProfile.findUnique({ where: { userId: auth.session.user.id }, select: { id: true } });
  if (!me) return NextResponse.json({ claims: [] });
  const rows = await prisma.guaranteeClaim.findMany({
    where: { assignedProviderId: me.id, status: { in: ["open", "pro_accepted", "reassigned", "rework_done"] }, NOT: { status: "open", declinedAt: { not: null } } },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { booking: { select: { job: { select: { title: true, areaLabel: true } } } } },
  });
  return NextResponse.json({
    claims: rows.map((c) => ({ id: c.id, status: c.status, title: c.booking.job.title, areaLabel: c.booking.job.areaLabel, respondBy: c.respondBy.toISOString(), reassigned: c.assignedProviderId !== c.providerId })),
  });
}
