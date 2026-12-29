// Shape of GET /api/mobile/bookings/[id] as the Pro app uses it. Fields added
// by the redesign are optional so the app keeps working against a backend that
// hasn't been updated yet.
export interface BookingData {
  id: string;
  status: string;
  paymentMode?: "CASH_WALLET" | "PROTECTED";
  totalPKR: number;
  payoutPKR: number;
  commissionPKR?: number;
  commissionPct?: number;
  /** Customer ad-reward already taken off the price (PKR) - funded from Servigic's commission. */
  rewardDiscountPKR?: number;
  areaLabel?: string;
  timeline?: Record<string, string> | null;
  completionPhotoUrl?: string | null;
  jobsCompleted?: number;
  jobTitle: string;
  categoryIcon: string;
  jobLat: number;
  jobLng: number;
  exactAddress: string | null;
  otherPartyName: string;
  otherPartyPhone: string | null;
  revealStage: "LOCKED" | "MASKED" | "FULL";
  hasReview: boolean;
  totalDurationMinutes?: number | null;
  workDurationMinutes?: number | null;
  estimatedPartsNote?: string | null;
  /** Visit charge from the bid, and the price asked at the home (see components/VisitChargeCard). */
  visitChargePKR?: number;
  visit?: import("../../lib/api").VisitInfo | null;
  /** Booked from a "price after visit" bid: totalPKR is 0 until the customer accepts the price named at the home. */
  priceAfterVisit?: boolean;
  /** Honest payment check (server 2026-12-29+): agreed cash, his answer, the customer's once both answered. */
  amountCheck?: import("../../components/PaymentAnswer").AmountCheck;
  /** Hadees cards for a Pakistan booking while switched on (null otherwise). */
  honesty?: import("../../components/PaymentAnswer").Honesty;
}

export interface BookingActions {
  advance: () => void;
  busy: boolean;
  openMessages: () => void;
  openCancel: () => void;
}
