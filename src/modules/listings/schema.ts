import { noContact, PUBLIC_TEXT_RULE } from "@/modules/messages/safety";
import { z } from "zod";

export const CONDITIONS = [
  ["new", "New"],
  ["like_new", "Like new"],
  ["good", "Good"],
  ["fair", "Fair"],
  ["refurbished", "Refurbished"],
] as const;

export const MAX_PHOTOS = 10;
const MAX_PRICE_CENTS = 10_000_000; // $100,000

/**
 * Parses a dollar amount typed by a vendor ("25", "25.5", "$1,200.00") into cents.
 * Returns null when blank, NaN when it isn't a valid amount.
 */
export function dollarsToCents(input: string | null | undefined): number | null {
  const s = (input ?? "").trim().replace(/^\$/, "").replace(/,/g, "").trim();
  if (s === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return Number.NaN;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export function centsToDollars(cents: number | null | undefined): string {
  if (cents == null) return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

const money = (label: string) =>
  z.string().optional().transform((v, ctx) => {
    const cents = dollarsToCents(v);
    if (cents !== null && (Number.isNaN(cents) || cents > MAX_PRICE_CENTS)) {
      ctx.addIssue({ code: "custom", message: `Enter ${label} like 25 or 25.50` });
      return null;
    }
    return cents;
  });

export const listingSchema = z
  .object({
    organizationId: z.uuid(),
    productId: z.uuid().optional(),
    category: z.string().min(1, "Choose a category"),
    title: z.string().trim().min(3, "Give your item a short name").max(120).refine(noContact(false), PUBLIC_TEXT_RULE),
    description: z.string().trim().max(4000).refine(noContact(false), PUBLIC_TEXT_RULE).default(""),
    condition: z.enum(["new", "like_new", "good", "fair", "refurbished"]),
    brand: z.string().trim().max(60).default(""),
    model: z.string().trim().max(60).default(""),
    photoPaths: z.array(z.string().max(200)).max(MAX_PHOTOS, `Up to ${MAX_PHOTOS} photos`),
    rents: z.boolean(),
    dailyRate: money("a daily price"),
    weeklyRate: money("a weekly price"),
    deposit: money("a deposit"),
    minDays: z.coerce.number().int().min(1).max(90).default(1),
    bookingMode: z.enum(["instant", "request"]).default("instant"),
    sells: z.boolean(),
    gives: z.boolean().default(false),
    salePrice: money("a price"),
    quantity: z.coerce.number({ error: "How many do you have?" }).int().min(1, "At least 1").max(999),
    intent: z.enum(["draft", "publish"]),
  })
  .superRefine((v, ctx) => {
    if (v.gives && (v.rents || v.sells)) {
      ctx.addIssue({ code: "custom", path: ["rents"], message: "A giveaway is free: untick rent and sell, or untick give away" });
    }
    if (!v.rents && !v.sells && !v.gives) ctx.addIssue({ code: "custom", path: ["rents"], message: "Choose rent, sell or both, or give it away" });
    if (v.rents && !v.dailyRate) ctx.addIssue({ code: "custom", path: ["dailyRate"], message: "Enter a price per day" });
    if (v.rents && v.weeklyRate && v.dailyRate && v.weeklyRate > v.dailyRate * 7) {
      ctx.addIssue({ code: "custom", path: ["weeklyRate"], message: "A week should cost no more than 7 days" });
    }
    if (v.sells && !v.salePrice) ctx.addIssue({ code: "custom", path: ["salePrice"], message: "Enter a price" });
    if (v.intent === "publish" && v.photoPaths.length === 0) {
      ctx.addIssue({ code: "custom", path: ["photoPaths"], message: "Add at least one photo before publishing" });
    }
    for (const p of v.photoPaths) {
      if (!p.startsWith(`${v.organizationId}/`)) ctx.addIssue({ code: "custom", path: ["photoPaths"], message: "Upload the photos again" });
    }
  });

export type ListingInput = z.infer<typeof listingSchema>;

/** Arguments for the save_listing database function. */
export function toSaveListingArgs(v: ListingInput) {
  return {
    p_organization_id: v.organizationId,
    p_product_id: v.productId ?? null,
    p_category_slug: v.category,
    p_title: v.title,
    p_description: v.description,
    p_condition: v.condition,
    p_brand: v.brand,
    p_model: v.model,
    p_photo_paths: v.photoPaths,
    p_rent: v.rents && !v.gives
      ? {
          daily_rate_cents: v.dailyRate,
          weekly_rate_cents: v.weeklyRate ?? null,
          deposit_cents: v.deposit ?? 0,
          min_rental_days: v.minDays,
          booking_mode: v.bookingMode,
        }
      : null,
    // A giveaway is a sale offer at $0 (pick-up only, never for rent).
    p_sale: v.gives ? { sale_price_cents: 0 } : v.sells ? { sale_price_cents: v.salePrice } : null,
    p_quantity: v.quantity,
    p_publish: v.intent === "publish",
  };
}

/** Database error codes from save_listing and set_listing_status, as messages a vendor can act on. */
export const LISTING_ERRORS: Record<string, { field?: keyof ListingInput; message: string }> = {
  photo_required: { field: "photoPaths", message: "Add at least one photo before publishing" },
  too_many_photos: { field: "photoPaths", message: `Up to ${MAX_PHOTOS} photos` },
  photo_not_in_store: { field: "photoPaths", message: "Upload the photos again" },
  offer_required: { field: "rents", message: "Choose rent, sell or both" },
  daily_rate_required: { field: "dailyRate", message: "Enter a price per day" },
  sale_price_required: { field: "salePrice", message: "Enter a price" },
  giveaway_not_rentable: { field: "rents", message: "A giveaway can't also be rented" },
  offer_type_not_allowed: { field: "category", message: "This category doesn't allow that yet" },
  category_not_found: { field: "category", message: "Choose a category" },
  title_required: { field: "title", message: "Give your item a short name" },
  quantity_invalid: { field: "quantity", message: "Enter a number from 1 to 999" },
  quantity_below_reserved: { field: "quantity", message: "Some units are already booked. Keep at least that many." },
  store_not_active: { message: "Your store isn't active yet. New stores may need a quick check by our team before listings go live." },
  plan_listing_limit: { message: "Your plan's listing limit is reached. Pause another listing first." },
  account_suspended: { message: "Your account is suspended, so listings can't go live." },
  location_required: { message: "Add a pickup location to your store first." },
  listing_locked: { message: "This listing can no longer be changed." },
  listing_not_found: { message: "We couldn't find that listing." },
  not_a_member: { message: "Only the store's owner or a manager can do that." },
  not_authenticated: { message: "Please sign in again." },
};
