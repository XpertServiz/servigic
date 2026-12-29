// Servigic mobile API client — shared logic for both apps/customer and apps/pro.
//
// Not wired up as a real npm workspace package (Metro's node_modules
// transform rules for TS files in linked workspace packages need extra
// config we can't verify without running `expo start`, which isn't
// available in this environment). This file is the source of truth —
// apps/customer/src/lib/api.ts and apps/pro/src/lib/api.ts are exact
// copies of it. If you change one, copy the change to the other two.
//
// Talks to the same Next.js backend the web app uses. Auth is a Bearer JWT
// from POST /api/mobile/auth/login (see src/lib/mobileAuth.ts in the web
// app) — every other endpoint is a normal web API route made mobile-aware
// by src/lib/requireRole.ts checking for an Authorization header first.

import * as SecureStore from "expo-secure-store";
import * as FileSystem from "expo-file-system/legacy";

const TOKEN_KEY = "servigic_token";

export class ApiError extends Error {
  status: number;
  // Machine-readable `code` plus the full JSON body, for the few errors the
  // UI reacts to specially (e.g. DUPLICATE_OPEN_JOB, OPEN_JOB_LIMIT).
  code?: string;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
    if (typeof data.code === "string") this.code = data.code;
  }
}

let apiBaseUrl = "http://localhost:3000";
let authToken: string | null = null;

export const getApiBaseUrl = () => apiBaseUrl;
export function configureApiClient(baseUrl: string) {
  apiBaseUrl = baseUrl;
}

export async function loadStoredToken(): Promise<string | null> {
  authToken = await SecureStore.getItemAsync(TOKEN_KEY);
  return authToken;
}

export async function setAuthToken(token: string | null) {
  authToken = token;
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      // What this build understands: the server only sends "price after visit" bids and bid voice notes to apps that say so.
      "X-Servigic-Features": "pav,bidvoice,payamount",
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...options.headers,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? res.statusText, res.status, data);
  return data as T;
}

/** Names and icons of every category, public (also before sign-in). */
export function getPublicTrades(country?: string, city?: string) {
  const q = country ? `?country=${encodeURIComponent(country)}${city ? `&city=${encodeURIComponent(city)}` : ""}` : "";
  return request<{ trades: { trade: string; name: string; icon: string }[] }>(`/api/mobile/trades${q}`);
}

// ─── Language ───
// Public (works before login): which language to *suggest* for this country.
export function getMarket() {
  return request<{ country: string; countryName: string; suggestedLocale: string; appDefaultLocale?: string | null; chatLanguage?: string; hero?: string | null }>("/api/mobile/market");
}

// Persists the chosen language on the user's account.
export function updateMyLanguage(language: string) {
  return request<{ language: string }>("/api/mobile/me", { method: "PATCH", body: JSON.stringify({ language }) });
}

// ─── Auth ───
export function login(phone: string, password: string) {
  return request<{
    token: string;
    user: { id: string; name: string; role: "CUSTOMER" | "PROVIDER"; phone: string; language?: string };
  }>(
    "/api/mobile/auth/login",
    // `role` makes a number that holds both a customer and a pro account open the one this app is for.
    { method: "POST", body: JSON.stringify({ phone, password, role: "CUSTOMER" }) }
  );
}

export function register(input: {
  role: "CUSTOMER" | "PROVIDER";
  name: string;
  phone: string;
  email?: string;
  password: string;
  city?: string;
  referralCode?: string;
  deviceId?: string;
  confirmPassword?: string;
  country?: string;
  terms?: TermsInput;
}) {
  return request<{ userId: string; phone: string; verified?: boolean; linked?: boolean; referral?: "applied" | "invalid" | "none" }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// ─── Forgot password (works before login) ───
export function forgotPassword(phone: string) {
  return request<{ sent: true }>("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ phone }) });
}

export function resetPassword(input: { phone: string; code: string; password: string; confirmPassword: string }) {
  return request<{ ok: true }>("/api/auth/reset-password", { method: "POST", body: JSON.stringify(input) });
}

// ─── Assistant (chatbot): answers come from the app's own FAQ texts; only unknown questions reach the server ───
export interface ChatKb {
  lang: string;
  ui: Record<string, string>;
  entries: { id: string; q: string; a: string }[];
  suggested: string[];
}
export function getChatKb(lang: string, country: string) {
  return request<ChatKb>(`/api/chat/kb?lang=${encodeURIComponent(lang)}&country=${encodeURIComponent(country)}`);
}
export function askChat(lang: string, country: string, question: string) {
  return request<{ answer: string | null; source: string }>("/api/chat/ask", { method: "POST", body: JSON.stringify({ lang, country, question }) });
}

export function verifyOtp(userId: string, code: string) {
  return request<{ verified: true }>("/api/auth/otp/verify", {
    method: "POST",
    body: JSON.stringify({ userId, code }),
  });
}

export function resendOtp(userId: string) {
  return request<{ sent: true }>("/api/auth/otp/resend", { method: "POST", body: JSON.stringify({ userId }) });
}

export function getMe() {
  return request<{ user: Record<string, unknown> & { language?: string } }>("/api/mobile/me");
}

export function registerPushToken(token: string) {
  return request<{ ok: true }>("/api/mobile/push-token", { method: "POST", body: JSON.stringify({ token }) });
}

// ─── Notifications (bell icon) ───
export function getNotifications() {
  return request<{
    notifications: { id: string; type: string; title: string; body: string; linkUrl: string | null; isRead: boolean; createdAt: string }[];
    unreadCount: number;
  }>("/api/mobile/notifications");
}

export function markNotificationsRead() {
  return request<{ ok: true }>("/api/mobile/notifications", { method: "POST" });
}

// ─── Ad-reward discount (PKR 50 off the next booking; rules enforced server-side) ───
export type AdDiscountState = {
  amountPKR: number;
  weeklyLimit: number;
  earnedThisWeek: number;
  remainingThisWeek: number;
  pendingCredits: number;
  nextAvailableAt: string | null;
};

export function getAdDiscountState() {
  return request<AdDiscountState>("/api/mobile/rewards/ad-discount");
}

export function claimAdDiscount() {
  return request<AdDiscountState & { credit: { id: string; amountPKR: number } }>("/api/mobile/rewards/ad-discount", { method: "POST" });
}


// ─── Market config (handoff section 11.6) ───
export type MarketConfig = {
  legacyOpen: boolean;
  country: string | null;
  market: { id: string; name: string; status: "WAITLIST" | "PILOT" | "LIVE"; cities: string[]; currency: string; phoneCode: string; timezone: string } | null;
  acceptingJobs: boolean;
  trades: Record<string, boolean>;
  // Admin-controlled (Admin > Settings): announcement, minimum app version, store links, support WhatsApp.
  app?: {
    announcement: { title: string; body: string; audience: "ALL" | "CUSTOMER" | "PROVIDER" } | null;
    minVersionCode: number;
    storeUrls: { pro: string | null; customer: string | null };
    supportWhatsapp: string | null;
    minTopUpPKR: number;
    features?: AppFeatures;
  };
  // The country's words in every app language (ID document, police document, payout methods, payment methods).
  docs?: Record<"id" | "police" | "payout" | "pay", Record<string, string>>;
};

export type GeoPoint = { lat: number; lng: number };

// With a map point (GPS or job pin) the server checks it against the drawn service-zone geofence.
export function getMarketConfig(city?: string | null, point?: GeoPoint | null) {
  const q: string[] = [];
  if (city) q.push(`city=${encodeURIComponent(city)}`);
  if (point) q.push(`lat=${point.lat}`, `lng=${point.lng}`);
  // Which app is asking: each app has its own "oldest build allowed" (Admin > Settings).
  q.push("app=customer");
  return request<MarketConfig>(`/api/mobile/config?${q.join("&")}`);
}

export function joinWaitlist(input: { trade?: string; role?: "CUSTOMER" | "PROVIDER"; city?: string; email?: string; phone?: string; lat?: number; lng?: number; area?: string }) {
  return request<{ ok: true }>("/api/mobile/waitlist", { method: "POST", body: JSON.stringify(input) });
}

// ─── Categories ───
export function getCategories() {
  return request<{
    categories: { id: string; name: string; icon: string; slug: string; trade: string; available: boolean; subServices: { id: string; name: string }[] }[];
    acceptingJobs: boolean;
    market: { id: string; name: string; status: string } | null;
  }>("/api/mobile/categories");
}

// ─── Customer: jobs ───
export function createJob(input: Record<string, unknown>) {
  return request<{ job: { id: string }; dispatchedCount: number }>("/api/jobs", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getMyJobs() {
  return request<{ jobs: { id: string; title: string; status: string; areaLabel: string; createdAt?: string; category: { icon: string; name: string }; _count: { bids: number } }[] }>(
    "/api/jobs?scope=mine"
  );
}

export function getJobDetail(jobId: string) {
  return request<{ job: Record<string, unknown>; bids: Record<string, unknown>[]; notifiedCount: number; noBidsAfterMin: number }>(`/api/mobile/jobs/${jobId}`);
}

// Requests: change or cancel one before a bid is accepted, keep one open longer (or reopen it), and the open-request counter.
export function editJob(jobId: string, input: { title?: string; description?: string; budgetPKR?: number | null; areaLabel?: string }) {
  return request<{ ok: true }>(`/api/mobile/jobs/${jobId}`, { method: "PATCH", body: JSON.stringify(input) });
}
export function cancelJob(jobId: string) {
  return request<{ ok: true }>(`/api/mobile/jobs/${jobId}/cancel`, { method: "POST" });
}
export function keepJobOpen(jobId: string) {
  return request<{ ok: true; biddingClosesAt: string; reopened: boolean; days: number }>(`/api/mobile/jobs/${jobId}/keep-open`, { method: "POST" });
}
export function getRequestQuota() {
  return request<{ open: number; max: number; remaining: number }>("/api/mobile/jobs/quota");
}

// Customer widens the search for a job with no bids (+5 km per tap, server-capped).
export function widenJobSearch(jobId: string) {
  return request<{ extraRadiusKm: number; newlyNotified: number; notifiedCount: number }>(`/api/mobile/jobs/${jobId}/widen`, { method: "POST" });
}

export function acceptBid(bidId: string) {
  return request<{ booking: { id: string } }>(`/api/bids/${bidId}/accept`, { method: "POST" });
}

export function declineBid(bidId: string, reason: string) {
  return request<{ bid: Record<string, unknown> }>(`/api/bids/${bidId}/decline`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function counterBid(bidId: string, counterPricePKR: number) {
  return request<{ bid: Record<string, unknown> }>(`/api/bids/${bidId}/counter`, {
    method: "POST",
    body: JSON.stringify({ counterPricePKR }),
  });
}

// ─── Provider: dispatch feed + bidding ───
export function getProviderJobFeed() {
  return request<{
    jobs: { id: string; title: string; areaLabel: string; urgency: string; categoryIcon: string; categoryName: string; alreadyBid: boolean }[];
    isOnline: boolean;
  }>("/api/mobile/provider/jobs");
}

// The realistic price range for a service in a city (in that city's currency): behind the customer's "Your offer" field.
export type PriceGuide = { currency: string; floor: number; low: number; suggested: number; high: number };
export function getPriceGuide(categoryId: string, city: string) {
  return request<{ guide: PriceGuide | null }>(`/api/market/price-guide?categoryId=${encodeURIComponent(categoryId)}&city=${encodeURIComponent(city)}`);
}

export function getProviderJobDetail(jobId: string) {
  return request<{
    job: Record<string, unknown>;
    myBid: Record<string, unknown> | null;
    bookingId: string | null;
    verificationLevel: number;
  }>(`/api/mobile/provider/jobs/${jobId}`);
}

export function submitBid(input: { jobId: string; pricePKR: number; etaMinutes: number; message?: string }) {
  return request<{ bid: Record<string, unknown> }>("/api/bids", { method: "POST", body: JSON.stringify(input) });
}

export function respondToCounter(bidId: string, action: "accept" | "decline") {
  return request<{ bid: Record<string, unknown> }>(`/api/bids/${bidId}/counter-response`, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
}

export function setOnline(isOnline: boolean) {
  return request<{ isOnline: boolean }>("/api/provider/online", { method: "POST", body: JSON.stringify({ isOnline }) });
}

export function getProviderProfile() {
  return request<{ profile: Record<string, unknown> | null }>("/api/provider/profile");
}

export function updateProviderProfile(input: Record<string, unknown>) {
  return request<{ profile: Record<string, unknown> }>("/api/provider/profile", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function getProviderEarnings() {
  return request<{
    payouts: { id: string; amountPKR: number; status: string; jobTitle: string; categoryIcon: string }[];
    totalSent: number;
    totalQueued: number;
    commissionPct: number;
  }>("/api/mobile/provider/earnings");
}

// ─── Bookings (both roles) ───
export function getMyBookings() {
  return request<{
    bookings: { id: string; status: string; totalPKR: number; payoutPKR: number; jobTitle: string; categoryIcon: string }[];
  }>("/api/mobile/bookings");
}

export function getBookingDetail(bookingId: string) {
  return request<{ booking: Record<string, unknown> }>(`/api/mobile/bookings/${bookingId}`);
}

export function submitPayment(bookingId: string, method: string, proofImageUrl: string) {
  return request<{ payment: Record<string, unknown> }>(`/api/bookings/${bookingId}/payment`, {
    method: "POST",
    body: JSON.stringify({ method, proofImageUrl }),
  });
}

export function updateBookingStatus(bookingId: string, status: "ON_MY_WAY" | "ARRIVED" | "WORKING" | "DONE") {
  return request<{ booking: Record<string, unknown> }>(`/api/bookings/${bookingId}/status`, {
    method: "POST",
    body: JSON.stringify({ status }),
  });
}

export function sendLocationPing(bookingId: string, lat: number, lng: number) {
  return request<{ ping: Record<string, unknown> }>(`/api/bookings/${bookingId}/location`, {
    method: "POST",
    body: JSON.stringify({ lat, lng }),
  });
}

export function getLatestLocation(bookingId: string) {
  return request<{ ping: { lat: number; lng: number } | null }>(`/api/bookings/${bookingId}/location`);
}

/** "Work done". Customer 55+: with the amount paid (and why, if it is not the agreed price). */
export function confirmBooking(bookingId: string, paid?: { paidPKR: number; reason?: string }) {
  return request<{ booking: Record<string, unknown> }>(`/api/bookings/${bookingId}/confirm`, { method: "POST", ...(paid ? { body: JSON.stringify(paid) } : {}) });
}

export function openDispute(bookingId: string, reason: string) {
  return request<{ dispute: Record<string, unknown> }>(`/api/bookings/${bookingId}/dispute`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function cancelBooking(bookingId: string, reasonCode: string, reasonNote?: string) {
  return request<{ ok: true }>(`/api/bookings/${bookingId}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reasonCode, reasonNote }),
  });
}

export function rebookJob(bookingId: string) {
  return request<{ job: { id: string } }>(`/api/bookings/${bookingId}/rebook`, { method: "POST" });
}

export function submitReview(bookingId: string, rating: number, tags: string[], comment?: string) {
  return request<{ review: Record<string, unknown> }>(`/api/bookings/${bookingId}/review`, {
    method: "POST",
    body: JSON.stringify({ rating, tags, comment }),
  });
}

export function getMessages(bookingId: string) {
  return request<{ messages: { id: string; body: string; senderId: string; sender: { name: string } }[] }>(
    `/api/bookings/${bookingId}/messages`
  );
}

export function sendMessage(bookingId: string, body: string) {
  // hidden: the server hid a phone number / contact detail in this message (the sender is told).
  return request<{ message: Record<string, unknown>; hidden?: boolean }>(`/api/bookings/${bookingId}/messages`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export function getBidWinProbability(jobId: string, pricePKR: number, etaMinutes: number) {
  return request<{ winProbability: number; isHeuristic: boolean }>("/api/ai/bids/win-probability", {
    method: "POST",
    body: JSON.stringify({ jobId, pricePKR, etaMinutes }),
  });
}

// ─── File upload (photos, KYC docs, payment proof) ───
// Uses expo-file-system's native multipart uploader instead of RN's
// fetch()+FormData bridge — the latter throws a native "Unsupported
// FormDataPart implementation" error on some Android devices/RN versions
// when appending a { uri, name, type } file part. uploadAsync talks to the
// same /api/mobile/upload route via a dedicated native upload task, which
// doesn't go through that bridge codepath at all.
export async function uploadFile(fileUri: string, fileName: string, mimeType: string): Promise<string> {
  const result = await FileSystem.uploadAsync(`${apiBaseUrl}/api/mobile/upload`, fileUri, {
    httpMethod: "POST",
    uploadType: FileSystem.FileSystemUploadType.MULTIPART,
    fieldName: "file",
    mimeType,
    parameters: { name: fileName },
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
  });

  let data: { url?: string; error?: string } = {};
  try {
    data = JSON.parse(result.body);
  } catch {
    // Non-JSON body (e.g. a plain-text 502 from an upstream failure) — fall
    // through and let the status-code check below produce the real error.
  }
  if (result.status < 200 || result.status >= 300) {
    throw new ApiError(data.error ?? `Upload failed (${result.status})`, result.status);
  }
  if (!data.url) throw new ApiError("Upload succeeded but no URL was returned", result.status);
  return data.url;
}

// ─── Job video: sent straight to UploadThing with a one-time link from our server (too big to pass through it) ───
export async function uploadJobVideo(fileUri: string, fileName: string, mimeType: string, size: number, durationSec?: number): Promise<string> {
  const signed = await request<{ uploadUrl: string; fileUrl: string }>("/api/mobile/upload/video-url", {
    method: "POST",
    body: JSON.stringify({ name: fileName, size, type: mimeType, ...(durationSec ? { durationSec } : {}) }),
  });
  const result = await FileSystem.uploadAsync(signed.uploadUrl, fileUri, {
    httpMethod: "PUT",
    uploadType: FileSystem.FileSystemUploadType.MULTIPART,
    fieldName: "file",
    mimeType,
  });
  if (result.status < 200 || result.status >= 300) throw new ApiError(result.status === 413 ? "VIDEO_TOO_LARGE" : `Upload failed (${result.status})`, result.status, { code: result.status === 413 ? "VIDEO_TOO_LARGE" : "UPLOAD_FAILED" });
  return signed.fileUrl;
}

// ─── Referrals ───
export type ReferralSummary = {
  code: string;
  enabled: boolean;
  role: "CUSTOMER" | "PROVIDER";
  offer: {
    customerDiscountPKR: number;
    customerMinJobPKR: number;
    customerReferrerCreditPKR: number;
    proReferrerCreditPKR: number;
    proJobsRequired: number;
    proFreeJobs: number;
  };
  myWelcome: { discountPKR: number; minJobPKR: number; freeJobsLeft: number } | null;
  earnedPKR: number;
  availablePKR: number;
  pendingCount: number;
  releasedCount: number;
  entries: { id: string; amountPKR: number; createdAt: string; used: boolean }[];
  referrals: { id: string; name: string; status: "PENDING" | "RELEASED"; createdAt: string }[];
};

export function getReferral() {
  return request<ReferralSummary>("/api/mobile/referral");
}

// ─── Customer Terms / Pro Agreement (accepted and e-signed at sign-up) ───
export type AgreementDoc = {
  kind: string;
  role: string;
  country: string;
  countryName: string;
  version: string;
  title: string;
  summary: string[];
  sections: { title: string; paragraphs: string[] }[];
  hash: string;
};
export type TermsInput = { version: string; hash: string; signedName: string; locale?: string };

export function getAgreement(role: "CUSTOMER" | "PROVIDER", country?: string) {
  return request<{ agreement: AgreementDoc }>(`/api/legal/agreement?role=${role}${country ? `&country=${encodeURIComponent(country)}` : ""}`);
}

export function getLegalStatus() {
  return request<{ pending: AgreementDoc | null; signed: { version: string; country: string; signedName: string; acceptedAt: string } | null }>("/api/legal/status");
}

export function acceptTerms(input: TermsInput) {
  return request<{ ok: true }>("/api/legal/accept", { method: "POST", body: JSON.stringify(input) });
}

// ─── Big Projects ───
export type BigProjectListItem = { id: string; reference: string; status: string; trades: string[]; city: string | null; area: string | null; createdAt: string; contractAmount: number | null; currency: string };
export type BigProjectDetail = {
  id: string; reference: string; status: string; trades: string[]; city: string | null; area: string | null; siteVisitAt: string | null; contractAmount: number | null; currency: string; warrantyDays: number;
  timeline: { type: string; body: string | null; at: string }[];
  estimate: { id: string; version: number; status: string; total: number; subtotal: number; discount: number; currency: string; validUntil: string | null; terms: string | null; items: { description: string; unit: string; qty: number; unitPrice: number; materialsBy: string }[]; link: string } | null;
  team: { name: string; trades: string[]; role: string; avatarUrl: string | null; verified: boolean }[];
  milestones: { id: string; title: string; status: string; dueDate: string | null; readyNote: string | null; photos: string[] }[];
  rating: number | null; ratingComment: string | null;
};
export function getMyProjects() {
  return request<{ enabled: boolean; projects: BigProjectListItem[] }>("/api/mobile/projects");
}
export function getProject(id: string) {
  return request<{ project: BigProjectDetail }>(`/api/mobile/projects/${id}`);
}
export function createProject(input: Record<string, unknown>) {
  return request<{ ok: true; reference: string; id: string }>("/api/mobile/projects", { method: "POST", body: JSON.stringify(input) });
}
export function answerProjectEstimate(id: string, action: "accept" | "revise" | "decline", comment?: string) {
  return request<{ ok: true }>(`/api/mobile/projects/${id}/estimate`, { method: "POST", body: JSON.stringify({ action, comment }) });
}

export function rateProject(id: string, rating: number, comment?: string) {
  return request<{ ok: true }>(`/api/mobile/projects/${id}/rate`, { method: "POST", body: JSON.stringify({ rating, comment }) });
}

// ─── Address search (Google while the month's free amount lasts, then a free map search) ───
export type AddressSuggestion = { id: string; title: string; subtitle: string };
export type AddressPlace = { lat: number; lng: number; address: string; area: string | null };
export function searchAddress(q: string, session: string, country?: string | null, near?: GeoPoint | null) {
  const p = [`q=${encodeURIComponent(q)}`, `session=${encodeURIComponent(session)}`];
  if (country) p.push(`country=${encodeURIComponent(country)}`);
  if (near) p.push(`lat=${near.lat}`, `lng=${near.lng}`);
  return request<{ source: "google" | "free"; items: AddressSuggestion[] }>(`/api/places/search?${p.join("&")}`);
}
export function getAddressPlace(id: string, session: string) {
  return request<{ place: AddressPlace }>(`/api/places/details?id=${encodeURIComponent(id)}&session=${encodeURIComponent(session)}`);
}

// ─── Price at the home / visit charge ───
export type VisitInfo = { status: string; chargePKR: number; bidPricePKR: number; askedPricePKR: number; note: string | null; askedAt: string; respondedAt?: string | null; customerReason?: string | null; proReason?: string | null };
export const CUSTOMER_REFUSE_REASONS = ["TOO_EXPENSIVE", "COMPARE", "NOT_NOW", "OTHER"] as const;
export const PRO_REFUSE_REASONS = ["FAIR_PRICE_REFUSED", "JOB_BIGGER", "OTHER"] as const;
export type VisitAction =
  | { action: "ASK"; pricePKR: number; note?: string }
  | { action: "REFUSE"; reason?: (typeof CUSTOMER_REFUSE_REASONS)[number] }
  | { action: "PRO_REASON"; reason: (typeof PRO_REFUSE_REASONS)[number] }
  | { action: "ACCEPT" | "PRO_RECEIVED" | "CONFIRM_PAID" | "NOT_PAID" };
export function visitAction(bookingId: string, body: VisitAction) {
  return request<{ ok: true; status?: string }>(`/api/mobile/bookings/${bookingId}/visit`, { method: "POST", body: JSON.stringify(body) });
}

// ─── New features (each switched on/off on the server; see app.features in the market config) ───
export type AppFeatures = {
  guarantee: { days: number; proHours: number } | null;
  verifiedBadges: boolean;
  priceGuide: boolean;
  whatsappBooking: string | null;
  voiceProblem: boolean;
  romanUrdu: boolean;
  urgentBooking: boolean;
};
export type ProBadges = { verified: boolean; police: boolean } | null;
export type FairRange = { min: number; max: number; source: "manual" | "auto"; city: string };
export type VoiceNote = { url: string; seconds: number | null } | null;
export type Slot = "MORNING" | "AFTERNOON" | "EVENING" | "NIGHT";

/** The usual price range for a service in a city (fair price guide). null when there is none. */
export function getFairPrice(categoryId: string, city: string, subServiceId?: string | null) {
  const q = `categoryId=${encodeURIComponent(categoryId)}&city=${encodeURIComponent(city)}${subServiceId ? `&subServiceId=${encodeURIComponent(subServiceId)}` : ""}`;
  return request<{ range: FairRange | null }>(`/api/market/fair-price?${q}`);
}

export type GuaranteeClaim = {
  id: string;
  status: "open" | "pro_accepted" | "rework_done" | "reassigned" | "rejected" | "closed";
  note: string;
  photos: string[];
  voiceUrl: string | null;
  voiceSeconds: number | null;
  respondBy: string;
  needsAdmin: boolean;
  declined: boolean;
  reassigned: boolean;
  partsPKR: number | null;
  partsNote: string | null;
  partsStatus: "PENDING" | "APPROVED" | "DECLINED" | null;
  rejectReason: string | null;
  createdAt: string;
};
export type GuaranteeInfo = { days: number; until: string | null; canClaim: boolean; claim: GuaranteeClaim | null } | null;
export type GuaranteeJob = {
  bookingId: string;
  title: string;
  description: string;
  areaLabel: string;
  originalPricePKR: number;
  exactAddress: string | null;
  lat: number | null;
  lng: number | null;
  customerName: string | null;
  customerPhone: string | null;
};
export type GuaranteeActionBody =
  | { action: "ACCEPT" | "DONE" | "PARTS_APPROVE" | "PARTS_DECLINE" | "CONFIRM_FIXED" | "NOT_FIXED" }
  | { action: "DECLINE"; reason?: string }
  | { action: "PARTS"; partsPKR: number; partsNote?: string };
export function getGuaranteeClaim(claimId: string) {
  return request<{ claim: GuaranteeClaim; job: GuaranteeJob; role: "pro" | "customer" }>(`/api/mobile/guarantee/${claimId}`);
}
export function guaranteeAction(claimId: string, body: GuaranteeActionBody) {
  return request<{ claim: GuaranteeClaim }>(`/api/mobile/guarantee/${claimId}`, { method: "POST", body: JSON.stringify(body) });
}

/** Customer: "the problem came back" on a completed job (one claim per job). */
export function claimGuarantee(bookingId: string, body: { note: string; photos: string[]; voiceUrl?: string; voiceSeconds?: number }) {
  return request<{ claim: GuaranteeClaim }>(`/api/mobile/bookings/${bookingId}/guarantee`, { method: "POST", body: JSON.stringify(body) });
}

/** Voice note (m4a, max 60 s / ~1 MB). Returns the stored address to send with the job or claim. */
export async function uploadVoice(fileUri: string): Promise<string> {
  const result = await FileSystem.uploadAsync(`${apiBaseUrl}/api/mobile/upload/voice`, fileUri, {
    httpMethod: "POST",
    uploadType: FileSystem.FileSystemUploadType.MULTIPART,
    fieldName: "file",
    mimeType: "audio/mp4",
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
  });
  let data: { url?: string; error?: string } = {};
  try {
    data = JSON.parse(result.body);
  } catch {}
  if (result.status < 200 || result.status >= 300 || !data.url) throw new ApiError(data.error ?? `Upload failed (${result.status})`, result.status);
  return data.url;
}

/** The amount paid (customer) or received (pro), once, after the job is marked done. Neither side sees the other's until both answered. */
export function submitPaymentAmount(bookingId: string, amountPKR: number, reason?: string) {
  return request<{ ok: true }>(`/api/mobile/bookings/${bookingId}/payment`, { method: "POST", body: JSON.stringify({ amountPKR, ...(reason ? { reason } : {}) }) });
}
