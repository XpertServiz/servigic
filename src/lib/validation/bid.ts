import { z } from "zod";

export const upsertBidSchema = z.object({
  jobId: z.string().cuid(),
  pricePKR: z.number().int().min(1),
  etaMinutes: z.number().int().min(1).max(2880),
  message: z.string().trim().max(500).optional(),
  // Informational only — never processed as payment, never part of any
  // commission/payout calculation. See servigic-parts-payment-copy-changes-v1.1 §1.
  estimatedPartsNote: z.string().trim().max(300).optional(),
  // Charged only if the customer refuses a higher price at the home; 0 = free visit. The range is checked per market.
  visitChargePKR: z.number().int().min(0).max(1000000).optional(),
  // "Urgent charge included" (urgent jobs): only explains a higher offer to the customer. No automatic surcharge.
  urgentChargeIncluded: z.boolean().optional(),
});

export const DECLINE_REASONS = ["Too expensive", "ETA too long", "Low rating", "Other"] as const;

export const declineBidSchema = z.object({
  reason: z.enum(DECLINE_REASONS),
  note: z.string().trim().max(200).optional(),
});

export const counterBidSchema = z.object({
  counterPricePKR: z.number().int().min(1),
});
