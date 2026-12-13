"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { frMessage } from "@/lib/i18n";
import { listingSchema } from "@/modules/listings/schema";
import { saveListing } from "@/modules/listings/service";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";

const item = z.object({
  title: z.string().max(200),
  description: z.string().max(4000),
  category: z.string().max(60),
  condition: z.enum(["new", "like_new", "good", "fair"]),
  /** sell: price is the sale price; rent: price is per day; give: free. */
  mode: z.enum(["sell", "rent", "give"]),
  priceCents: z.number().int().min(0).max(10_000_000).nullable(),
  photoPaths: z.array(z.string().max(200)).max(10),
});
export type ImportItem = z.infer<typeof item>;
export type ImportResult = { ok: true; productId: string } | { ok: false; error: string };

const dollars = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2));

/** Saves imported listings as drafts (never published here): the person checks each one first. */
export async function importListingsAction(organizationId: string, items: ImportItem[]): Promise<ImportResult[]> {
  const user = await requireUser("/sell/import");
  const m = (s: string) => frMessage(s, user.locale);
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === organizationId);
  if (!store || !canManageListings(store.role)) return items.map(() => ({ ok: false, error: m("Only the store's owner or a manager can add listings.") }));
  const results: ImportResult[] = [];
  for (const raw of items.slice(0, 25)) {
    const parsed = item.safeParse(raw);
    if (!parsed.success) { results.push({ ok: false, error: m("That item couldn't be read.") }); continue; }
    const v = parsed.data;
    const priced = v.mode !== "give" && v.priceCents ? dollars(v.priceCents) : "";
    const input = listingSchema.safeParse({
      organizationId, category: v.category, title: v.title.trim().slice(0, 120), description: v.description,
      condition: v.condition, brand: "", model: "", photoPaths: v.photoPaths,
      rents: v.mode === "rent", dailyRate: v.mode === "rent" ? priced : "", weeklyRate: "", deposit: "", minDays: 1, bookingMode: "request",
      sells: v.mode === "sell", gives: v.mode === "give", salePrice: v.mode === "sell" ? priced : "",
      quantity: 1, intent: "draft",
    });
    if (!input.success) {
      const first = input.error.issues[0];
      results.push({ ok: false, error: m(first?.message ?? "That item couldn't be saved.") });
      continue;
    }
    const saved = await saveListing(input.data);
    results.push(saved.ok ? { ok: true, productId: saved.productId } : { ok: false, error: m(saved.message) });
  }
  updateTag("listings");
  revalidatePath("/sell/listings");
  return results;
}
