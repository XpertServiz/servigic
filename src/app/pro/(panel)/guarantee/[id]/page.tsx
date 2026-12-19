import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Guarantee notifications link here (/pro/guarantee/<claimId>). The rework itself is handled in the Servigic Pro app;
// on the website we open the original booking of the pro who has the claim.
export default async function ProGuaranteeLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const [claim, me] = await Promise.all([
    prisma.guaranteeClaim.findUnique({ where: { id }, select: { bookingId: true, assignedProviderId: true } }),
    prisma.providerProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } }),
  ]);
  if (!claim || !me || claim.assignedProviderId !== me.id) notFound();
  redirect(`/pro/bookings/${claim.bookingId}`);
}
