import { prisma } from "@/lib/prisma";
import { encodeGeohash, haversineKm } from "@/lib/geo";
import { matchAreaByPoint, matchAreaByText } from "@/lib/areas";
import { dispatchJob } from "@/lib/dispatch";
import type { z } from "zod";
import type { createJobSchema } from "@/lib/validation/job";
import { isOurFile } from "@/lib/privateFiles";
import { urgentBookingOn, voiceProblemOn } from "@/lib/features";

export type JobSource = "app" | "website" | "whatsapp" | "admin";

const EMERGENCY_BIDDING_WINDOW_MIN = 30;
const STANDARD_BIDDING_WINDOW_HOURS = 24;

export type NewJobInput = Omit<z.infer<typeof createJobSchema>, "allowDuplicate">;

// The one place a job is created and sent to pros. Used by the Customer-app route (POST /api/jobs) and by
// the admin "post on behalf of a customer" route, so both go through exactly the same bidding window,
// geohash and dispatch (market checks / caps stay with the callers).
export async function createAndDispatchJob(customerId: string, data: NewJobInput, opts: { postedByAdminId?: string; source?: JobSource } = {}) {
  // Voice note: only our own stored file, only while the feature is on. Normal/urgent: only while that feature is on.
  const voice = voiceProblemOn() && isOurFile(data.voiceNoteUrl) ? { voiceNoteUrl: data.voiceNoteUrl, voiceNoteSeconds: data.voiceNoteSeconds ?? null } : {};
  const booking =
    urgentBookingOn() && data.bookingType
      ? { bookingType: data.bookingType, preferredDate: data.bookingType === "normal" ? data.preferredDate : null, preferredSlot: data.bookingType === "normal" ? data.preferredSlot : null }
      : {};
  let biddingClosesAt =
    data.urgency === "EMERGENCY"
      ? new Date(Date.now() + EMERGENCY_BIDDING_WINDOW_MIN * 60 * 1000)
      : new Date(Date.now() + STANDARD_BIDDING_WINDOW_HOURS * 60 * 60 * 1000);
  // A job booked for a time soon must be decided in time: bidding closes an hour before the arrival window ENDS, so the
  // pro still has an hour to come (never sooner than 30 minutes from now). "Today, evening 4-8" posted at 3:49 PM stays
  // open until 7 PM, not 4:19 PM.
  if (data.urgency === "SCHEDULED" && data.scheduledAt) {
    const windowEnd = new Date(data.scheduledAt).getTime() + (data.scheduledWindowMins ?? 60) * 60 * 1000;
    const beforeEnd = new Date(windowEnd - 60 * 60 * 1000);
    if (beforeEnd < biddingClosesAt) biddingClosesAt = new Date(Math.max(beforeEnd.getTime(), Date.now() + 30 * 60 * 1000));
  }

  const areaLabel = await areaLabelForPin(data.city, data.areaLabel, data.lat, data.lng);
  const title = data.title && data.title.length >= 5 ? data.title : await autoTitle(data.categoryId, data.subServiceId);

  const job = await prisma.job.create({
    data: {
      customerId,
      categoryId: data.categoryId,
      subServiceId: data.subServiceId,
      title,
      description: data.description,
      photos: data.photos,
      videoUrl: data.videoUrl,
      urgency: data.urgency,
      scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : undefined,
      scheduledWindowMins: data.urgency === "SCHEDULED" && data.scheduledAt ? (data.scheduledWindowMins ?? 60) : undefined,
      city: data.city,
      areaLabel,
      exactAddress: data.exactAddress,
      lat: data.lat,
      lng: data.lng,
      geohash: encodeGeohash(data.lat, data.lng),
      budgetPKR: data.budgetPKR,
      biddingClosesAt,
      postedByAdminId: opts.postedByAdminId,
      source: opts.source ?? null,
      ...voice,
      ...booking,
    },
  });

  const dispatchedCount = await dispatchJob(job);
  return { job, dispatchedCount: dispatchedCount ?? 0 };
}

/**
 * The area name pros see must match the pin. Older Customer apps kept an area from an earlier address search after the
 * pin was moved ("Rabia City" on a pin in another part of town). When the typed area is one of our known areas lying more
 * than 5 km from the pin, and the pin is in another known area, the pin's area is used instead. Anything else is kept.
 */
async function areaLabelForPin(city: string, label: string, lat: number, lng: number): Promise<string> {
  try {
    const areas = await prisma.area.findMany({ where: { city: { name: { equals: city, mode: "insensitive" } } } });
    if (areas.length === 0) return label;
    const typed = matchAreaByText(label, areas);
    if (!typed || typed.lat == null || typed.lng == null || haversineKm(lat, lng, typed.lat, typed.lng) <= 5) return label;
    const atPin = matchAreaByPoint(lat, lng, areas);
    return atPin && atPin.id !== typed.id ? atPin.name : label;
  } catch {
    return label;
  }
}

/** A title for a job posted with only a voice note: the service, and the sub-service when one was picked ("AC Technician – Gas refill"). */
async function autoTitle(categoryId: string, subServiceId?: string | null): Promise<string> {
  const [cat, sub] = await Promise.all([
    prisma.serviceCategory.findUnique({ where: { id: categoryId }, select: { name: true } }).catch(() => null),
    subServiceId ? prisma.subService.findUnique({ where: { id: subServiceId }, select: { name: true } }).catch(() => null) : Promise.resolve(null),
  ]);
  const base = cat?.name ?? "Service request";
  return (sub?.name ? `${base} – ${sub.name}` : `${base} – voice note`).slice(0, 120);
}
