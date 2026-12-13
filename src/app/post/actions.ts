"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { frMessage } from "@/lib/i18n";
import { listingSchema } from "@/modules/listings/schema";
import { saveListing } from "@/modules/listings/service";
import { nearbyPriceRange } from "@/modules/listings/price-hint.server";
import type { PriceRange } from "@/modules/listings/price-hint";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";
import { quickStartStore } from "@/modules/vendors/quick-start";
import { offerListing } from "@/modules/requests/service";

const START_ERRORS: Record<string, [string, string]> = {
  postal_code_invalid: ["Enter a postal code like E1B 2C3.", "Entrez un code postal comme E1B 2C3."],
  city_required: ["Enter your town.", "Entrez votre ville."],
  region_not_open: ["We're only open in New Brunswick for now.", "Nous sommes ouverts seulement au Nouveau-Brunswick pour l'instant."],
  too_many_stores: ["Too many new stores today. Try again tomorrow.", "Trop de nouvelles boutiques aujourd'hui. Réessayez demain."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};

/** First listing: creates the person's personal store from their postal code and town. */
export async function startStoreAction(postalCode: string, city: string): Promise<{ ok: true; organizationId: string } | { ok: false; error: string }> {
  const user = await requireUser("/post");
  const r = await quickStartStore(String(postalCode ?? "").slice(0, 10), String(city ?? "").slice(0, 60));
  if (r.ok) return r;
  return { ok: false, error: START_ERRORS[r.error][user.locale === "fr-CA" ? 1 : 0] };
}

export async function priceHintAction(category: string, mode: "sell" | "rent"): Promise<PriceRange | null> {
  await requireUser("/post");
  if (!/^[a-z-]{2,40}$/.test(category) || (mode !== "sell" && mode !== "rent")) return null;
  return nearbyPriceRange(category, mode);
}

const quick = z.object({
  organizationId: z.uuid(),
  photoPaths: z.array(z.string().max(200)).max(10),
  title: z.string().max(200),
  description: z.string().max(4000),
  category: z.string().max(60),
  condition: z.enum(["new", "like_new", "good", "fair"]),
  mode: z.enum(["sell", "rent", "give"]),
  price: z.string().max(20),
  publish: z.boolean(),
  requestId: z.uuid().nullish(),
});
export type QuickListing = z.infer<typeof quick>;
export type QuickResult =
  | { ok: true; productId: string; shareCode: string; status: string; needsPayouts: boolean; offered: boolean }
  | { ok: false; error?: string; fieldErrors?: Record<string, string> };

/** One-screen publish: everything not on the screen gets a sensible default (1 item, ask before booking). */
export async function publishQuickAction(input: QuickListing): Promise<QuickResult> {
  const user = await requireUser("/post");
  const m = (s: string) => frMessage(s, user.locale);
  const parsed = quick.safeParse(input);
  if (!parsed.success) return { ok: false, error: m("Something went wrong saving your listing. Please try again.") };
  const v = parsed.data;
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === v.organizationId);
  if (!store || !canManageListings(store.role)) return { ok: false, error: m("Only the store's owner or a manager can edit listings.") };

  const checked = listingSchema.safeParse({
    organizationId: v.organizationId, category: v.category, title: v.title, description: v.description, condition: v.condition,
    brand: "", model: "", photoPaths: v.photoPaths,
    rents: v.mode === "rent", dailyRate: v.mode === "rent" ? v.price : "", weeklyRate: "", deposit: "", minDays: 1, bookingMode: "request",
    sells: v.mode === "sell", gives: v.mode === "give", salePrice: v.mode === "sell" ? v.price : "",
    quantity: 1, intent: v.publish ? "publish" : "draft",
  });
  if (!checked.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of checked.error.issues) {
      const key = String(issue.path[0] ?? "form");
      const field = key === "dailyRate" || key === "salePrice" ? "price" : key === "rents" ? "mode" : key;
      fieldErrors[field] ??= m(issue.message);
    }
    return { ok: false, fieldErrors };
  }
  const saved = await saveListing(checked.data);
  if (!saved.ok) return saved.field ? { ok: false, fieldErrors: { [saved.field === "photoPaths" ? "photoPaths" : saved.field]: m(saved.message) } } : { ok: false, error: m(saved.message) };

  updateTag(`listing:${saved.shareCode}`);
  updateTag("listings");
  if (store.handle) updateTag(`storefront:${store.handle}`);
  // Posted from a request: send it to the person who asked once it's live (or waiting for a check).
  const offered = Boolean(v.requestId && saved.status === "published" && (await offerListing(v.requestId, saved.productId, "")).ok);
  return { ok: true, productId: saved.productId, shareCode: saved.shareCode, status: saved.status, needsPayouts: v.mode !== "give" && !store.payouts_enabled, offered };
}
