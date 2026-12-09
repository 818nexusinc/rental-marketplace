/**
 * Transaction risk rules (spec §17). Deterministic and explainable: each rule that fires adds a
 * plain-language reason. Only lawful, non-protected signals (order history, account age, value,
 * velocity). Nothing here suspends anyone: "manual_review" sends the order to a person.
 */

export const RISK_RULES_VERSION = "2026-12-09.1";

export interface RiskSignals {
  offerType: "rent" | "sale";
  /** Deposit for rentals, price for purchases, in cents. */
  valueCents: number;
  accountAgeDays: number;
  ordersLast24h: number;
  lateReturns: number;
  problemReturns: number;
}

export const RISK_THRESHOLDS = {
  problemReturns: 2,
  lateReturns: 3,
  ordersPerDay: 5,
  newAccountDays: 1,
  newAccountValueCents: 50_000,
};

export interface RiskVerdict { outcome: "proceed" | "manual_review"; reasons: string[]; rulesVersion: string }

export function assessRisk(s: RiskSignals, t = RISK_THRESHOLDS): RiskVerdict {
  const reasons: string[] = [];
  if (s.problemReturns >= t.problemReturns) reasons.push(`${s.problemReturns} past returns with a reported problem`);
  if (s.lateReturns >= t.lateReturns) reasons.push(`${s.lateReturns} past late returns`);
  if (s.ordersLast24h >= t.ordersPerDay) reasons.push(`${s.ordersLast24h} orders in the last 24 hours`);
  if (s.accountAgeDays < t.newAccountDays && s.valueCents > t.newAccountValueCents) {
    reasons.push(`account less than a day old, ${s.offerType === "rent" ? "deposit" : "price"} over $${t.newAccountValueCents / 100}`);
  }
  return { outcome: reasons.length ? "manual_review" : "proceed", reasons, rulesVersion: RISK_RULES_VERSION };
}
