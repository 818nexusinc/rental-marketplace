import "server-only";
import { z } from "zod";
import { listCategories } from "@/modules/listings/service";
import { runAgent } from "./runner";

const SYSTEM = `You help shoppers on a local rent-or-buy marketplace in New Brunswick, Canada find things.
Turn their description into search filters only. Use the category list given; pick none if unsure.
mode: "rent" if they want to borrow or rent, "buy" to purchase, "free" for giveaways, null if unclear.
keywords: 1 to 4 plain words that would appear in a listing title (no prices, no dates).
city: a New Brunswick town only if they named one. Never invent prices, availability or stores.`;

export const conciergeSchema = (slugs: [string, ...string[]]) => z.object({
  keywords: z.string().max(60),
  category: z.enum(slugs).nullable(),
  mode: z.enum(["rent", "buy", "free"]).nullable(),
  city: z.string().max(40).nullable(),
});

/** Description -> browse URL (search itself stays deterministic). Null when the concierge is off or fails. */
export async function conciergeSearch(text: string, opts: { profileId: string | null; fr: boolean }): Promise<string | null> {
  const description = text.trim().slice(0, 300);
  if (description.length < 3) return null;
  const categories = await listCategories();
  const slugs = categories.map((c) => c.slug) as [string, ...string[]];
  const r = await runAgent({
    key: "concierge", system: SYSTEM, schema: conciergeSchema(slugs), profileId: opts.profileId, maxTokens: 400,
    prompt: `Categories:\n${categories.map((c) => `- ${c.slug}: ${c.name_en}`).join("\n")}\n\nShopper wrote: ${description}`,
  });
  if (!r.ok) return null;
  return conciergeUrl(r.output, opts.fr);
}

export function conciergeUrl(f: { keywords: string; category: string | null; mode: "rent" | "buy" | "free" | null; city: string | null }, fr: boolean): string {
  const q = new URLSearchParams();
  const words = f.keywords.replace(/[^\p{L}\p{N}' -]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (words) q.set("q", words);
  if (f.category && /^[a-z0-9-]{2,40}$/.test(f.category)) q.set("category", f.category);
  if (f.mode) q.set("mode", f.mode);
  if (f.city && /^[\p{L}\p{M}' .-]{2,40}$/u.test(f.city)) q.set("near", f.city);
  q.set("ai", "1");
  if (fr) q.set("lang", "fr");
  return `/browse?${q.toString()}`;
}
