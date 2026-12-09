/** One row of `refund_split`: how much of a refund is one store's share, and what is left of its transfer. */
export interface RefundSplitRow {
  vendor_order_id: string;
  organization_id: string;
  vendor_cents: number;
  stripe_transfer_id: string | null;
  reversible_cents: number | null;
}

export interface PlannedReversal {
  vendorOrderId: string;
  transferId: string;
  /** What to reverse in Stripe now. */
  amountCents: number;
  /** Store share that can't be reversed from the transfer (already fully reversed); staff must recover it. */
  shortfallCents: number;
}

/**
 * Which transfers to reverse for a refund. Stores not paid yet need nothing: their share is
 * simply taken off what they're owed. Paid stores give back their share, up to what is left of
 * their transfer.
 */
export function planReversals(rows: RefundSplitRow[]): PlannedReversal[] {
  const out: PlannedReversal[] = [];
  for (const r of rows) {
    if (!r.stripe_transfer_id || r.vendor_cents <= 0) continue;
    const left = Math.max(0, r.reversible_cents ?? 0);
    const amount = Math.min(r.vendor_cents, left);
    out.push({ vendorOrderId: r.vendor_order_id, transferId: r.stripe_transfer_id, amountCents: amount, shortfallCents: r.vendor_cents - amount });
  }
  return out;
}
