export type VerificationDocumentStatus = "pending" | "approved" | "rejected";

export type VerificationDocument = {
  id: string;
  kind: string;
  status: VerificationDocumentStatus;
  content_type: string;
  size_bytes: number;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type VerificationOverview = {
  required: string[];
  missing: string[];
  documents: VerificationDocument[];
};

export const VERIFICATION_KIND_LABELS: Record<string, string> = {
  ghana_card_front: "Ghana Card (front)",
  ghana_card_back: "Ghana Card (back)",
  selfie: "Selfie holding Ghana Card",
  driver_licence: "Driver's licence",
  vehicle_registration: "Vehicle registration",
  insurance: "Vehicle insurance",
  business_registration: "Business registration",
  category_licence: "Category licence",
  premises_photo: "Premises photo",
};

export function verificationKindLabel(kind: string): string {
  return VERIFICATION_KIND_LABELS[kind] ?? kind.replace(/_/g, " ");
}

export const VERIFICATION_STATUS_LABEL: Record<string, string> = {
  pending: "In review",
  approved: "Approved",
  rejected: "Rejected",
};
