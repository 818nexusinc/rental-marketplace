/**
 * Risk-based verification levels (spec §12). A person's level is derived only from current
 * verified badges (database view public.trust_badges). Requirements are rules, not AI output.
 */

export type VerificationKind =
  | "email" | "phone" | "address" | "identity_document" | "business" | "payout_account" | "insurance" | "category_approval";

export type VerificationLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface SubjectBadges {
  registered: boolean;
  termsAccepted: boolean;
  verified: ReadonlySet<VerificationKind>;
}

export function verificationLevel(s: SubjectBadges): VerificationLevel {
  if (!s.registered) return 0;
  if (!s.verified.has("email") || !s.termsAccepted) return 0;
  let level: VerificationLevel = 1;
  if (s.verified.has("phone") && s.verified.has("address")) level = 2;
  if (level === 2 && s.verified.has("identity_document")) level = 3;
  if (level === 3 && s.verified.has("business") && s.verified.has("payout_account")) level = 4;
  if (level === 4 && s.verified.has("category_approval")) level = 5;
  return level;
}

export interface TransactionContext {
  offerType: "rent" | "sale";
  /** Replacement value or price of the goods, in cents. */
  valueCents: number;
  categoryMinLevel: VerificationLevel;
  categoryHighRisk: boolean;
}

/** Thresholds are configuration; these defaults are documented in docs/TRUST_AND_VERIFICATION.md. */
export const DEFAULT_THRESHOLDS = {
  rentalIdCheckAboveCents: 50_000,  // rentals of items worth more than $500 need ID
  saleIdCheckAboveCents: 200_000,   // purchases above $2,000 need ID
};

export function requiredCustomerLevel(t: TransactionContext, thresholds = DEFAULT_THRESHOLDS): VerificationLevel {
  let required: VerificationLevel = Math.max(1, t.categoryMinLevel) as VerificationLevel;
  if (t.offerType === "rent") required = Math.max(required, 2) as VerificationLevel;
  const idThreshold = t.offerType === "rent" ? thresholds.rentalIdCheckAboveCents : thresholds.saleIdCheckAboveCents;
  if (t.valueCents > idThreshold || t.categoryHighRisk) required = Math.max(required, 3) as VerificationLevel;
  return required;
}

export type RiskOutcome = "proceed" | "request_verification" | "manual_review";

export function evaluateCustomerEligibility(
  badges: SubjectBadges,
  t: TransactionContext,
): { outcome: RiskOutcome; currentLevel: VerificationLevel; requiredLevel: VerificationLevel; reasons: string[] } {
  const currentLevel = verificationLevel(badges);
  const requiredLevel = requiredCustomerLevel(t);
  const reasons: string[] = [];
  if (currentLevel >= requiredLevel) return { outcome: "proceed", currentLevel, requiredLevel, reasons };
  reasons.push(`level ${currentLevel} below required ${requiredLevel}`);
  if (t.categoryHighRisk) reasons.push("high-risk category");
  return { outcome: t.categoryHighRisk ? "manual_review" : "request_verification", currentLevel, requiredLevel, reasons };
}
