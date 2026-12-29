// Anti-Disintermediation System — staged contact reveal (v7 §2.2).
//
// Replaces the single UNLOCKED_STATUSES boolean that used to flip true the
// instant a booking hit CONFIRMED (revealing name+phone+exact address
// together). Now: masked in-app chat only from CONFIRMED, full reveal only
// once the pro marks ON_MY_WAY — closing the acceptance-to-departure window
// where most bypass collusion happens. EMERGENCY jobs skip straight to FULL
// at CONFIRMED since speed matters more there than the anti-bypass window.
export type RevealStage = "LOCKED" | "MASKED" | "FULL";

const FULL_STATUSES = ["ON_MY_WAY", "ARRIVED", "WORKING", "DONE", "COMPLETED", "DISPUTED", "CANCELLED"];
const MASKED_STATUSES = ["CONFIRMED"];

// The phone number is shown only while it is needed to reach each other: from "On my way" until the pro marks the job done.
// Afterwards (done, completed, cancelled, disputed) it is hidden again, so the next job is booked through Servigic.
const PHONE_STATUSES = ["ON_MY_WAY", "ARRIVED", "WORKING"];
export function phoneVisible(bookingStatus: string): boolean {
  return PHONE_STATUSES.includes(bookingStatus);
}

/**
 * The stage the screens get: once the job is done (or cancelled / disputed) the contact card is closed ("LOCKED"), so every app
 * version hides the number and its Call button (older Customer apps always show a Call button on "FULL").
 */
export function contactStage(bookingStatus: string, jobUrgency: string): RevealStage {
  const stage = computeRevealStage(bookingStatus, jobUrgency);
  return stage === "FULL" && !phoneVisible(bookingStatus) ? "LOCKED" : stage;
}

export function computeRevealStage(bookingStatus: string, jobUrgency: string): RevealStage {
  if (FULL_STATUSES.includes(bookingStatus)) return "FULL";
  if (MASKED_STATUSES.includes(bookingStatus)) return "MASKED"; // never earlier than "On my way", emergency or not
  return "LOCKED";
}
