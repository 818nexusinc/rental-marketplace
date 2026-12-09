import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { StatementRow } from "./payout-statement-format";

/** Owners and finance members: payouts and take-backs between two Moncton dates (inclusive). */
export async function storePayoutStatement(orgId: string, from: string, to: string): Promise<StatementRow[]> {
  const { data, error } = await (await createSupabaseServerClient())
    .rpc("store_payout_statement", { p_org: orgId, p_from: from, p_to: to });
  if (error) throw new Error(`store_payout_statement: ${error.message}`);
  return ((data ?? []) as StatementRow[]).map((r) => ({
    ...r,
    amount_cents: Number(r.amount_cents),
    gross_cents: r.gross_cents === null ? null : Number(r.gross_cents),
    commission_cents: r.commission_cents === null ? null : Number(r.commission_cents),
  }));
}

/** Same roles as the database check: owner or finance. */
export function canReadPayoutStatement(role: string): boolean {
  return role === "owner" || role === "finance";
}
