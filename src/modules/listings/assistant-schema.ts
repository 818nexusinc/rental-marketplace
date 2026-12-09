import { z } from "zod";
import { CONDITIONS } from "./schema";

/** What the AI drafts. Every field is a suggestion the vendor reviews before saving. */
export function draftSchema(categorySlugs: [string, ...string[]]) {
  return z.object({
    category: z.enum(categorySlugs).describe("Best matching category slug from the list"),
    title: z.string().describe("Short, specific listing title, under 80 characters"),
    description: z.string().describe("2 to 5 short sentences: what it is, what's included, what it's good for. Only facts from the photos or notes."),
    condition: z.enum(CONDITIONS.map(([k]) => k) as [string, ...string[]]),
    brand: z.string().nullable(),
    model: z.string().nullable(),
    suggested_daily_rate_dollars: z.number().nullable().describe("Typical New Brunswick rental price per day in CAD, or null if renting makes no sense"),
    suggested_deposit_dollars: z.number().nullable().describe("Refundable deposit in CAD covering likely damage, or null"),
    suggested_sale_price_dollars: z.number().nullable().describe("Fair used price in CAD, or null"),
    check_before_publishing: z.array(z.string()).describe("Up to 3 things the vendor should check or add (e.g. missing accessories, model number)"),
  });
}

export type ListingDraft = z.infer<ReturnType<typeof draftSchema>>;

/** Cleans a draft for the form: trims lengths, rounds money to sensible steps, drops nonsense. */
export function tidyDraft(d: ListingDraft): ListingDraft {
  const money = (n: number | null, step: number) => (n == null || !Number.isFinite(n) || n <= 0 || n > 100_000 ? null : Math.max(step, Math.round(n / step) * step));
  return {
    ...d,
    title: d.title.trim().slice(0, 120),
    description: d.description.trim().slice(0, 4000),
    brand: d.brand?.trim().slice(0, 60) || null,
    model: d.model?.trim().slice(0, 60) || null,
    suggested_daily_rate_dollars: money(d.suggested_daily_rate_dollars, 1),
    suggested_deposit_dollars: money(d.suggested_deposit_dollars, 5),
    suggested_sale_price_dollars: money(d.suggested_sale_price_dollars, 5),
    check_before_publishing: d.check_before_publishing.slice(0, 3).map((s) => s.trim().slice(0, 200)).filter(Boolean),
  };
}

export const MAX_DRAFTS_PER_DAY = 20;
export const MAX_DRAFT_PHOTOS = 3;
