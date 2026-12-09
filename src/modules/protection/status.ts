/**
 * Customer-facing protection wording (spec §3, §25). Insurance, deposits, waivers and vendor
 * insurance are different things and are never described interchangeably. The word "insured"
 * appears only when coverage for this specific transaction is confirmed.
 */

export type InsuranceStatus =
  | "not_required" | "unavailable" | "quote_available" | "selected" | "coverage_pending" | "coverage_active"
  | "coverage_expired" | "coverage_cancelled" | "under_review" | "claim_submitted" | "claim_resolved";

export interface ProtectionRecord {
  insuranceStatus: InsuranceStatus;
  coverageConfirmedAt?: string | null;
  insurancePolicyRef?: string | null;
  hasSecurityDeposit: boolean;
  depositCents?: number;
}

export interface ProtectionSummary {
  insuranceLabel: string;
  isInsured: boolean;
  depositLabel: string | null;
  disclaimer: string;
}

const INSURANCE_LABELS: Record<InsuranceStatus, string> = {
  not_required: "No insurance required for this order",
  unavailable: "Insurance not available for this order",
  quote_available: "Insurance quote available",
  selected: "Insurance selected, not yet confirmed",
  coverage_pending: "Insurance pending confirmation",
  coverage_active: "Insured: coverage confirmed for this order",
  coverage_expired: "Insurance coverage expired",
  coverage_cancelled: "Insurance coverage cancelled",
  under_review: "Insurance under review",
  claim_submitted: "Insurance claim submitted",
  claim_resolved: "Insurance claim resolved",
};

const cad = (cents: number) =>
  new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(cents / 100);

export function summarizeProtection(r: ProtectionRecord): ProtectionSummary {
  const confirmed = r.insuranceStatus === "coverage_active" && !!r.coverageConfirmedAt && !!r.insurancePolicyRef;
  const status: InsuranceStatus = r.insuranceStatus === "coverage_active" && !confirmed ? "coverage_pending" : r.insuranceStatus;
  return {
    insuranceLabel: INSURANCE_LABELS[status],
    isInsured: confirmed,
    depositLabel: r.hasSecurityDeposit && r.depositCents
      ? `Refundable security deposit of ${cad(r.depositCents)} held on your card (this is not insurance)`
      : null,
    disclaimer: confirmed
      ? "Coverage terms, limits and exclusions are in your policy documents."
      : "This order is not insured. A vendor having its own insurance does not make this order insured.",
  };
}
