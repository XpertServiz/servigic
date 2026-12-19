// ID card, selfie and police certificate images are only ever shown to staff through /api/admin/kyc/[providerId], which checks
// the role, logs the view (KycViewLog) and streams the file from a short-lived signed link. Pages pass these addresses instead
// of the stored file address.
export type KycKind = "cnic" | "cnicBack" | "selfie" | "police" | "doc";

export function kycUrl(providerId: string, kind: KycKind, docId?: string): string {
  return `/api/admin/kyc/${encodeURIComponent(providerId)}?kind=${kind}${docId ? `&doc=${encodeURIComponent(docId)}` : ""}`;
}
