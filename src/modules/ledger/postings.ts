/**
 * Double-entry postings (spec §69). Builders return balanced lines; the database rejects
 * any unbalanced transaction at commit as a second line of defence.
 * Deposits and taxes are liabilities, never revenue. Vendor earnings are payables.
 */

export const ACCOUNTS = {
  stripeBalance: "1000",
  vendorPayables: "2000",
  depositsHeld: "2100",
  gstHstPayable: "2200",
  pstQstPayable: "2210",
  rentalCommission: "4000",
  salesCommission: "4010",
  deliveryFees: "4100",
  processingFees: "5000",
} as const;

export interface LedgerLine {
  accountCode: string;
  organizationId?: string;
  debitCents: number;
  creditCents: number;
}

export function assertBalanced(lines: LedgerLine[]): void {
  let debits = 0;
  let credits = 0;
  for (const l of lines) {
    if (!Number.isInteger(l.debitCents) || !Number.isInteger(l.creditCents)) throw new Error("amounts must be integer cents");
    if (l.debitCents < 0 || l.creditCents < 0) throw new Error("amounts must be non-negative");
    if ((l.debitCents === 0) === (l.creditCents === 0)) throw new Error("each line is a debit or a credit");
    debits += l.debitCents;
    credits += l.creditCents;
  }
  if (debits !== credits) throw new Error(`unbalanced: debits ${debits} credits ${credits}`);
}

export interface VendorSaleLine {
  organizationId: string;
  offerType: "rent" | "sale";
  /** Goods or rental charge plus vendor fees, before tax. */
  amountCents: number;
  commissionCents: number;
  deliveryFeeCents: number;
}

export interface PaymentCapture {
  vendorLines: VendorSaleLine[];
  gstHstCents: number;
  pstQstCents: number;
}

/** Posting for a captured customer payment (deposit holds are posted separately, only if captured). */
export function postPaymentCaptured(p: PaymentCapture): LedgerLine[] {
  const lines: LedgerLine[] = [];
  let total = p.gstHstCents + p.pstQstCents;
  for (const v of p.vendorLines) {
    if (v.commissionCents > v.amountCents) throw new Error("commission exceeds amount");
    total += v.amountCents + v.deliveryFeeCents;
    lines.push({ accountCode: ACCOUNTS.vendorPayables, organizationId: v.organizationId, debitCents: 0, creditCents: v.amountCents - v.commissionCents + v.deliveryFeeCents });
    if (v.commissionCents > 0) {
      lines.push({
        accountCode: v.offerType === "rent" ? ACCOUNTS.rentalCommission : ACCOUNTS.salesCommission,
        organizationId: v.organizationId, debitCents: 0, creditCents: v.commissionCents,
      });
    }
  }
  if (p.gstHstCents > 0) lines.push({ accountCode: ACCOUNTS.gstHstPayable, debitCents: 0, creditCents: p.gstHstCents });
  if (p.pstQstCents > 0) lines.push({ accountCode: ACCOUNTS.pstQstPayable, debitCents: 0, creditCents: p.pstQstCents });
  lines.unshift({ accountCode: ACCOUNTS.stripeBalance, debitCents: total, creditCents: 0 });
  const nonZero = lines.filter((l) => l.debitCents > 0 || l.creditCents > 0);
  assertBalanced(nonZero);
  return nonZero;
}

/** Reversing entry: corrections never edit history (spec §69). */
export function reverse(lines: LedgerLine[]): LedgerLine[] {
  return lines.map((l) => ({ ...l, debitCents: l.creditCents, creditCents: l.debitCents }));
}
