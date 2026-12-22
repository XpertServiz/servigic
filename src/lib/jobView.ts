import type { Job, ProviderProfile } from "@prisma/client";
import { signedUrl } from "@/lib/privateFiles";
import { proVerificationOn, urgentBookingOn, voiceProblemOn } from "@/lib/features";

/** Booking type, slot and voice note of a job for the apps and the admin panel (the voice note as a signed, expiring link). */
export async function jobExtras(
  job: Pick<Job, "bookingType" | "preferredDate" | "preferredSlot" | "urgency" | "voiceNoteUrl" | "voiceNoteSeconds" | "urgentNoOfferAt"> & { voiceNoteRemovedAt?: Date | null },
  opts: { admin?: boolean } = {},
) {
  // A voice note reported for a phone number / address is hidden from pros and the customer; admins still hear it.
  const removed = Boolean(job.voiceNoteRemovedAt);
  const voiceUrl = voiceProblemOn() && job.voiceNoteUrl && (!removed || opts.admin) ? await signedUrl(job.voiceNoteUrl) : null;
  return {
    // Older jobs: an emergency counts as urgent.
    bookingType: urgentBookingOn() ? (job.bookingType ?? (job.urgency === "EMERGENCY" ? "urgent" : null)) : null,
    preferredDate: job.preferredDate,
    preferredSlot: job.preferredSlot,
    voiceNote: voiceUrl ? { url: voiceUrl, seconds: job.voiceNoteSeconds ?? null } : null,
    urgentNoOffer: Boolean(job.urgentNoOfferAt),
    voiceRemoved: removed,
  };
}

/** The badges on a pro's offer / profile (FEATURE_PRO_VERIFICATION). Never the ID number or images. */
export function proBadges(p: Pick<ProviderProfile, "isVerified" | "policeVerifiedAt">) {
  return proVerificationOn() ? { verified: p.isVerified, police: Boolean(p.policeVerifiedAt) } : null;
}
