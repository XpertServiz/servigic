import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/requireRole";
import { checkRateLimit } from "@/lib/rateLimit";
import { getMarkets } from "@/lib/marketConfig";
import { proServesJob, radiusLimitsFor } from "@/lib/dispatch";
import { notify } from "@/lib/notify";

// Pro: "the customer said a phone number / address in the voice note". The voice note is hidden at once from every pro
// and from the customer (the file stays; admins can listen and restore it in Admin > Jobs), and the customer is told.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole("PROVIDER");
  if (!auth.ok) return auth.response;
  const hit = await checkRateLimit(`voice-report:${auth.session.user.id}`, 10, 3600);
  if (!hit.ok) return NextResponse.json({ error: "Too many reports. Please try again later." }, { status: 429 });

  const { id } = await params;
  const [job, profile] = await Promise.all([
    prisma.job.findUnique({ where: { id }, include: { category: true } }),
    prisma.providerProfile.findUnique({ where: { userId: auth.session.user.id } }),
  ]);
  if (!job || !profile || !job.voiceNoteUrl) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (job.voiceNoteRemovedAt) return NextResponse.json({ ok: true, already: true });

  // Only a pro who can see this job (has bid on it, or it is in his area and trade) may report it.
  const myBid = await prisma.bid.findUnique({ where: { jobId_providerId: { jobId: job.id, providerId: profile.id } }, select: { id: true } });
  if (!myBid) {
    const [markets, settings, proUser, reqHeaders] = await Promise.all([
      getMarkets(),
      prisma.siteSettings.findUnique({ where: { id: "singleton" } }),
      prisma.user.findUnique({ where: { id: auth.session.user.id }, select: { city: true } }),
      headers(),
    ]);
    const verdict = proServesJob({
      provider: profile,
      userCity: proUser?.city,
      job,
      trade: job.category.trade,
      markets,
      limits: radiusLimitsFor(settings, markets, job.city),
      requestCountry: reqHeaders.get("x-vercel-ip-country") || reqHeaders.get("cf-ipcountry"),
    });
    if (!verdict.ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const claimed = await prisma.job.updateMany({ where: { id: job.id, voiceNoteRemovedAt: null }, data: { voiceNoteRemovedAt: new Date(), voiceNoteReportedBy: profile.id } });
  if (claimed.count === 1) {
    await notify({
      userId: job.customerId,
      type: "STATUS_UPDATE",
      title: "Voice note hata diya gaya",
      body: "Aapke voice note mein phone number ya address tha. Yeh allowed nahi hai - offer accept karne par pro ko yeh khud mil jata hai. Masla text mein likhein. (Phone numbers and addresses are not allowed in voice notes.)",
      linkUrl: `/jobs/${job.id}`,
      pushData: { jobId: job.id },
    }).catch((e) => console.error("[voice-report] notify failed", e));
  }
  return NextResponse.json({ ok: true });
}
