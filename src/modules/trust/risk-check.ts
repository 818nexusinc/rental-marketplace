import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { assessRisk, type RiskSignals } from "./risk";

/**
 * Runs the risk rules for a checkout and records the assessment. A flagged checkout opens a staff
 * case (once per customer and listing) unless staff already approved it. Errors in the signals
 * lookup let the order through: the rules add a review, they never decide on their own.
 */
export async function checkoutRisk(input: { customerId: string; shareCode: string; offerType: "rent" | "sale"; valueCents: number }):
  Promise<"proceed" | "under_review"> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("customer_risk_signals", { p_profile: input.customerId });
  const row = ((data ?? []) as { account_age_days: number; orders_last_24h: number; late_returns: number; problem_returns: number }[])[0];
  if (error || !row) {
    console.error("risk signals unavailable", error?.message);
    return "proceed";
  }
  const signals: RiskSignals = {
    offerType: input.offerType, valueCents: input.valueCents, accountAgeDays: row.account_age_days,
    ordersLast24h: row.orders_last_24h, lateReturns: row.late_returns, problemReturns: row.problem_returns,
  };
  const verdict = assessRisk(signals);
  let outcome: "proceed" | "under_review" = "proceed";
  if (verdict.outcome === "manual_review") {
    const { data: approved } = await db.rpc("risk_approved", { p_profile: input.customerId, p_share_code: input.shareCode });
    if (!approved) {
      outcome = "under_review";
      await db.rpc("request_risk_review", { p_profile: input.customerId, p_share_code: input.shareCode, p_reasons: verdict.reasons, p_signals: { ...signals } });
    }
  }
  await db.rpc("record_risk_assessment", {
    p_profile: input.customerId, p_rules_version: verdict.rulesVersion, p_signals: { ...signals, shareCode: input.shareCode, staffApproved: verdict.outcome === "manual_review" && outcome === "proceed" },
    p_outcome: verdict.outcome, p_reasons: verdict.reasons,
  });
  return outcome;
}

/** Staff approve a flagged customer for that listing for 7 days. */
export async function approveRiskReview(caseId: string, staffId: string): Promise<string | null> {
  const { error } = await createSupabaseAdminClient().rpc("approve_risk_review", { p_case: caseId, p_staff: staffId });
  return error ? error.message : null;
}
