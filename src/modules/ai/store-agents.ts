import "server-only";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Insights } from "@/modules/vendors/insights";
import { utilisation } from "@/modules/vendors/insights";
import { runAgent } from "./runner";

interface OfferRow { id: string; offer_type: "rent" | "sale"; daily_rate_cents: number | null; weekly_rate_cents: number | null; sale_price_cents: number | null; product_id: string }

async function storeOffers(orgId: string): Promise<(OfferRow & { title: string })[]> {
  const { data } = await createSupabaseAdminClient().from("product_offers")
    .select("id, offer_type, daily_rate_cents, weekly_rate_cents, sale_price_cents, product_id, products!inner(title, organization_id, status)")
    .eq("products.organization_id", orgId).eq("products.status", "published").eq("is_active", true);
  type R = OfferRow & { products: { title: string } };
  return ((data ?? []) as unknown as R[]).map((r) => ({ ...r, title: r.products.title }));
}

const pricingSchema = z.object({
  suggestions: z.array(z.object({
    offer_id: z.string(),
    daily_rate_cents: z.number().int().positive().nullable(),
    sale_price_cents: z.number().int().positive().nullable(),
    reason: z.string().max(300),
  })).max(10),
});

const PRICING_SYSTEM = `You suggest prices for a small store on a local rent-or-buy marketplace in New Brunswick, Canada.
Use only the numbers given: booked share of days, orders, visits and current prices. Suggest a change only where the numbers
support it (e.g. booked almost every day -> modest raise; many visits but no orders -> modest cut). Keep each new price within
25% of the current one, in whole dollars. Give a short plain reason using the numbers. Fewer, well-supported suggestions are better.
Never mention insurance or guarantees.`;

/** Pricing agent: proposes price changes; the store applies or rejects each one. Returns how many were proposed. */
export async function suggestPrices(orgId: string, profileId: string, insights: Insights): Promise<{ ok: true; proposed: number } | { ok: false; error: string }> {
  const offers = await storeOffers(orgId);
  if (offers.length === 0) return { ok: false, error: "no_items" };
  const stats = new Map(insights.items.map((i) => [i.id, i]));
  const lines = offers.map((o) => {
    const s = stats.get(o.product_id);
    const booked = s ? utilisation(s, insights.totals.days_in_period) : 0;
    return `- offer ${o.id} | ${o.title} | ${o.offer_type} | ${o.offer_type === "rent" ? `daily ${(o.daily_rate_cents ?? 0) / 100}$` : `price ${(o.sale_price_cents ?? 0) / 100}$`} | booked ${booked}% of days | orders ${s?.orders ?? 0} | visits ${s?.visits ?? 0}`;
  }).join("\n");
  const r = await runAgent({ key: "pricing", minAutonomy: 2, system: PRICING_SYSTEM, schema: pricingSchema, profileId, organizationId: orgId,
    prompt: `Period: last ${Math.round(insights.totals.days_in_period / 30)} months.\nItems:\n${lines}` });
  if (!r.ok) return { ok: false, error: r.error };
  const db = createSupabaseAdminClient();
  const byId = new Map(offers.map((o) => [o.id, o]));
  let proposed = 0;
  for (const s of r.output.suggestions) {
    const o = byId.get(s.offer_id);
    if (!o) continue; // the model can only propose for this store's own offers
    const round = (c: number | null) => (c == null ? null : Math.max(100, Math.round(c / 100) * 100));
    const { error } = await db.rpc("propose_price_change", {
      p_offer: o.id, p_daily: o.offer_type === "rent" ? round(s.daily_rate_cents) : null, p_weekly: null,
      p_sale: o.offer_type === "sale" ? round(s.sale_price_cents) : null, p_rationale: s.reason,
    });
    if (!error) proposed++;
  }
  return { ok: true, proposed };
}

const summarySchema = z.object({ summary: z.string().max(900), next_steps: z.array(z.string().max(200)).max(3) });

/** Vendor success agent: a short plain-language read of the store's numbers (not stored). */
export async function summariseStore(orgId: string, profileId: string, insights: Insights, fr: boolean) {
  const t = insights.totals;
  const items = insights.items.slice(0, 15).map((i) => `${i.title}: earned ${i.revenue_cents / 100}$, ${i.orders} orders, booked ${utilisation(i, t.days_in_period)}%, ${i.visits} visits`).join("\n");
  return runAgent({
    key: "vendor_success", system: `You help a small store owner on a local marketplace understand their numbers. Write ${fr ? "in Canadian French" : "in plain English"}, warm and brief. Use only the numbers given; don't invent causes. Suggest at most three concrete next steps they can do in the app (adjust a price, add photos, block dates, share an item, set a returns policy). Never give tax, legal or insurance advice.`,
    schema: summarySchema, profileId, organizationId: orgId, maxTokens: 800,
    prompt: `Totals (12 months): gross ${t.gross_cents / 100}$, refunds ${t.refunded_cents / 100}$, orders ${t.orders}, customers ${t.customers} (${t.repeat_customers} repeat), offline bookings ${t.offline_bookings}.\nItems:\n${items || "(none)"}`,
  });
}

export interface PriceProposal { id: string; subject_id: string; payload: { daily_rate_cents?: number; sale_price_cents?: number; was: { daily_rate_cents: number | null; sale_price_cents: number | null } }; rationale: string; created_at: string }

export async function openPriceProposals(orgId: string): Promise<(PriceProposal & { title: string })[]> {
  const db = await createSupabaseServerClient();
  const { data } = await db.from("ai_proposals").select("id, subject_id, payload, rationale, created_at").eq("organization_id", orgId).eq("status", "proposed")
    .gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false });
  const rows = (data ?? []) as PriceProposal[];
  if (rows.length === 0) return [];
  const { data: offers } = await db.from("product_offers").select("id, products(title)").in("id", rows.map((r) => r.subject_id));
  const titles = new Map(((offers ?? []) as unknown as { id: string; products: { title: string } }[]).map((o) => [o.id, o.products.title]));
  return rows.map((r) => ({ ...r, title: titles.get(r.subject_id) ?? "" }));
}

export async function decideProposal(id: string, apply: boolean): Promise<string> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("decide_ai_proposal", { p_id: id, p_apply: apply });
  if (error) return ["not_allowed", "already_decided"].find((k) => error.message.includes(k)) ?? "failed";
  return String(data);
}
