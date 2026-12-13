import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface InvoiceLine { label: string; fr?: string; cents: number; note?: string }
export interface InvoiceStore { name: string; items: { title: string; detail: string; lines: InvoiceLine[]; subtotalCents: number }[]; deliveryFeeCents: number }
export interface Invoice {
  orderNumber: string; issuedAt: string; status: string; customerName: string; isSandbox: boolean;
  stores: InvoiceStore[]; subtotalCents: number; feesCents: number; taxCents: number; taxLabel: string | null;
  totalCents: number; depositHoldCents: number; refundedCents: number;
}

type Snapshot = {
  title?: string; start?: string; end?: string; kind?: string; quantity?: number; unitPriceCents?: number;
  lines?: InvoiceLine[]; cleaningFeeCents?: number; addons?: { name: string; quantity: number; cents: number }[];
  bulkDiscountCents?: number; bulkDiscountPercent?: number; promoCode?: string; promoCents?: number; taxLabel?: string; rentalChargeCents?: number; rentalDays?: number;
};

/**
 * Invoice for one order, built from the price snapshots frozen on the order (never re-priced).
 * Readable by the customer, a member of a store on the order, or staff.
 */
export async function getInvoice(userId: string, orderNumber: string): Promise<Invoice | null> {
  const db = createSupabaseAdminClient();
  const { data: o } = await db.from("orders")
    .select(`id, order_number, created_at, status, customer_profile_id, subtotal_cents, fees_cents, tax_cents, total_charged_cents, deposit_hold_cents, is_sandbox,
      profiles!orders_customer_profile_id_fkey(display_name),
      vendor_orders(organization_id, delivery_fee_cents, organizations(display_name), order_items(offer_type, quantity, line_subtotal_cents, price_snapshot)),
      payments(id, refunds(amount_cents, status))`)
    .eq("order_number", orderNumber).maybeSingle();
  if (!o) return null;
  type Row = {
    order_number: string; created_at: string; status: string; customer_profile_id: string; subtotal_cents: number; fees_cents: number; tax_cents: number;
    total_charged_cents: number; deposit_hold_cents: number; is_sandbox: boolean; profiles: { display_name: string | null } | null;
    vendor_orders: { organization_id: string; delivery_fee_cents: number | null; organizations: { display_name: string }; order_items: { offer_type: string; quantity: number; line_subtotal_cents: number; price_snapshot: Snapshot }[] }[];
    payments: { refunds: { amount_cents: number; status: string }[] }[];
  };
  const r = o as unknown as Row;

  // Who may see it: the customer, a store on the order, or staff.
  let allowed = r.customer_profile_id === userId;
  if (!allowed) {
    const sb = await createSupabaseServerClient();
    const { data: m } = await sb.from("organization_members").select("organization_id").eq("profile_id", userId)
      .in("organization_id", r.vendor_orders.map((v) => v.organization_id));
    allowed = Boolean(m?.length);
    if (!allowed) {
      const { data: staff } = await db.from("staff_roles").select("role").eq("profile_id", userId).limit(1);
      allowed = Boolean(staff?.length);
    }
  }
  if (!allowed) return null;

  let taxLabel: string | null = null;
  const stores: InvoiceStore[] = r.vendor_orders.map((vo) => ({
    name: vo.organizations.display_name,
    deliveryFeeCents: vo.delivery_fee_cents ?? 0,
    items: vo.order_items.map((it) => {
      const s = it.price_snapshot ?? {};
      taxLabel ??= s.taxLabel ?? null;
      const lines: InvoiceLine[] = [];
      if (it.offer_type === "rent") {
        if (s.lines?.length) lines.push(...s.lines);
        else if (s.rentalChargeCents != null) lines.push({ label: `Rental: ${s.rentalDays ?? ""} days`, fr: `Location : ${s.rentalDays ?? ""} j`, cents: s.rentalChargeCents });
        if (s.cleaningFeeCents) lines.push({ label: "Cleaning fee", fr: "Frais de nettoyage", cents: s.cleaningFeeCents });
        for (const a of s.addons ?? []) lines.push({ label: `${a.name}${a.quantity > 1 ? ` × ${a.quantity}` : ""}`, cents: a.cents });
      } else {
        lines.push({ label: `${s.quantity ?? it.quantity} × ${(s.unitPriceCents ?? 0) / 100} CAD`, fr: `${s.quantity ?? it.quantity} × ${(s.unitPriceCents ?? 0) / 100} $`, cents: (s.unitPriceCents ?? 0) * (s.quantity ?? it.quantity) });
        if (s.bulkDiscountCents) lines.push({ label: `Bulk discount (${s.bulkDiscountPercent}%)`, fr: `Rabais de quantité (${s.bulkDiscountPercent} %)`, cents: -s.bulkDiscountCents });
      }
      if (s.promoCents) lines.push({ label: `Promo code ${s.promoCode ?? ""}`, fr: `Code promo ${s.promoCode ?? ""}`, cents: -s.promoCents });
      return {
        title: s.title ?? "", subtotalCents: it.line_subtotal_cents, lines,
        detail: it.offer_type === "rent" ? `${s.start ?? ""} → ${s.end ?? ""}` : (s.kind === "sale" || it.offer_type === "sale" ? "purchase" : ""),
      };
    }),
  }));
  const refundedCents = r.payments.flatMap((p) => p.refunds).filter((x) => x.status === "succeeded").reduce((a, x) => a + x.amount_cents, 0);
  return {
    orderNumber: r.order_number, issuedAt: r.created_at, status: r.status, isSandbox: r.is_sandbox,
    // Stores and staff see the customer's short name only ("First L."), like everywhere else.
    customerName: r.customer_profile_id === userId ? r.profiles?.display_name ?? "" : shortName(r.profiles?.display_name ?? ""),
    stores, subtotalCents: r.subtotal_cents, feesCents: r.fees_cents, taxCents: r.tax_cents, taxLabel,
    totalCents: r.total_charged_cents, depositHoldCents: r.deposit_hold_cents, refundedCents,
  };
}

function shortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}
