import { z } from "zod";

export const PREFERRED_SLOTS = ["MORNING", "AFTERNOON", "EVENING", "NIGHT"] as const;

const jobFields = z.object({
  categoryId: z.string().cuid(),
  subServiceId: z.string().cuid().optional(),
  // Optional with a voice note: the server then names the job after the service (see jobCreate.ts). Older apps always send one.
  title: z.string().trim().max(120).default(""),
  // Optional when the job has a voice note or a photo (see the check below). Older apps always send 10+ characters.
  description: z.string().trim().max(1000).default(""),
  photos: z.array(z.string().url()).max(6).default([]),
  videoUrl: z.string().url().optional(),
  urgency: z.enum(["EMERGENCY", "TODAY", "SCHEDULED"]),
  scheduledAt: z.string().datetime().optional(),
  // Arrival window from scheduledAt, in minutes (one hour, or the rest of the day for "any time that day").
  scheduledWindowMins: z.number().int().min(30).max(24 * 60).optional(),
  city: z.string().trim().min(2),
  areaLabel: z.string().trim().min(2).max(80),
  exactAddress: z.string().trim().min(5).max(200),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  budgetPKR: z.number().int().min(0).optional(),
  // Set by the mobile app after the customer sees the "you already have an
  // open request nearby" prompt and chooses to post anyway.
  allowDuplicate: z.boolean().optional(),
  // Voice description (FEATURE_VOICE_PROBLEM): the address returned by /api/mobile/upload/voice.
  voiceNoteUrl: z.string().url().optional(),
  voiceNoteSeconds: z.number().int().min(1).max(60).optional(),
  // Normal | urgent booking (FEATURE_URGENT_BOOKING). urgency / scheduledAt are sent too, so the old fields stay right.
  bookingType: z.enum(["normal", "urgent"]).optional(),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  preferredSlot: z.enum(PREFERRED_SLOTS).optional(),
});

// A job needs at least one of: a description (10+ characters on its own), a voice note, a photo.
export const createJobSchema = jobFields.superRefine((d, ctx) => {
  if (d.title.length < 5 && !d.voiceNoteUrl) {
    ctx.addIssue({ code: "custom", path: ["title"], message: "Add a short title (at least 5 characters), or record a voice note." });
  }
  const hasMedia = Boolean(d.voiceNoteUrl) || d.photos.length > 0;
  if (!hasMedia && d.description.length < 10) {
    ctx.addIssue({ code: "custom", path: ["description"], message: "Describe the problem (at least 10 characters), or add a voice note or a photo." });
  }
  if (d.bookingType === "normal" && (!d.preferredDate || !d.preferredSlot)) {
    ctx.addIssue({ code: "custom", path: ["preferredSlot"], message: "Pick a day and a time slot." });
  }
});
