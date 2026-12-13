import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { modeFromEnv } from "@/modules/integrations/registry";
import { draftSchema, MAX_DRAFT_PHOTOS, MAX_DRAFTS_PER_DAY, tidyDraft, type ListingDraft } from "./assistant-schema";
import { listCategories } from "./service";

const MODEL = "claude-opus-5-5";
const BUCKET = "listing-photos";
const MEDIA: Record<string, "image/webp" | "image/jpeg" | "image/png"> = { webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

export function assistantEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return modeFromEnv(env.ANTHROPIC_MODE) !== "disabled" && Boolean(env.ANTHROPIC_API_KEY?.trim());
}

const SYSTEM = `You help people in New Brunswick, Canada list items on a local rent-or-buy marketplace.
From the photos and the owner's notes, draft a listing the owner will review and edit.
- Describe only what the photos show or the notes say. Don't invent specifications, accessories, ages or history; if something matters and is unknown, put it in check_before_publishing.
- Never say or imply the item, the rental or the renter is insured, protected or guaranteed, and don't mention warranties.
- Write in the language you're told to use. Plain and friendly; no emojis, no ALL CAPS, no hype.
- Prices are in Canadian dollars and are only suggestions: base daily rates on typical local rental shops and peer rentals, deposits on the cost of likely damage, sale prices on fair used value. Use null when an offer type doesn't fit.
- Pick the single best category from the list given.`;

export type DraftResult = { ok: true; draft: ListingDraft } | { ok: false; error: string };

/**
 * Drafts a listing from the store's uploaded photos and notes with Claude. The caller has
 * checked the person may manage this store's listings.
 */
/** Write in the vendor's language unless their notes are clearly in the other one. */
export function draftLanguage(locale: string, notes: string): "English" | "Canadian French" {
  const frenchWords = (notes.match(/\b(le|la|les|un|une|des|et|avec|pour|est|très|bon|état|neuf|usagé|à|vendre|louer)\b/gi) ?? []).length;
  const englishWords = (notes.match(/\b(the|a|an|and|with|for|is|very|good|condition|new|used|sell|rent)\b/gi) ?? []).length;
  if (frenchWords >= 3 && frenchWords > englishWords) return "Canadian French";
  if (englishWords >= 3 && englishWords > frenchWords) return "English";
  return locale === "fr-CA" ? "Canadian French" : "English";
}

export async function draftListing(input: { userId: string; organizationId: string; photoPaths: string[]; notes: string; locale?: string }): Promise<DraftResult> {
  if (!assistantEnabled()) return { ok: false, error: "The listing assistant isn't switched on yet." };
  const notes = input.notes.trim().slice(0, 1000);
  const paths = input.photoPaths.filter((p) => p.startsWith(`${input.organizationId}/`) && /^[0-9a-f-]+\/[0-9a-f-]+\.(webp|jpg|jpeg|png)$/.test(p)).slice(0, MAX_DRAFT_PHOTOS);
  if (paths.length === 0 && notes.length < 3) return { ok: false, error: "Add a photo or a few words about the item first." };

  const db = createSupabaseAdminClient();
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await db.from("ai_listing_drafts").select("id", { count: "exact", head: true }).eq("profile_id", input.userId).gte("created_at", since);
  if ((count ?? 0) >= MAX_DRAFTS_PER_DAY) return { ok: false, error: `You've used today's ${MAX_DRAFTS_PER_DAY} drafts. You can still fill the form yourself.` };

  const images: Anthropic.Beta.BetaImageBlockParam[] = [];
  for (const p of paths) {
    const { data } = await db.storage.from(BUCKET).download(p);
    if (!data) continue;
    const ext = p.split(".").pop()!.toLowerCase();
    images.push({ type: "image", source: { type: "base64", media_type: MEDIA[ext], data: Buffer.from(await data.arrayBuffer()).toString("base64") } });
  }

  const categories = await listCategories();
  const slugs = categories.map((c) => c.slug) as [string, ...string[]];
  const categoryList = categories.map((c) => `- ${c.slug}: ${c.name_en}${c.examples_en ? ` (e.g. ${c.examples_en})` : ""}`).join("\n");
  const log = (status: "ok" | "refused" | "failed", usage?: { input_tokens: number; output_tokens: number }) =>
    db.from("ai_listing_drafts").insert({ profile_id: input.userId, organization_id: input.organizationId, model: MODEL, photo_count: images.length,
      status, input_tokens: usage?.input_tokens ?? null, output_tokens: usage?.output_tokens ?? null });

  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY!.trim(), timeout: 60_000, maxRetries: 1 });
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      // If the model declines, the API retries on a suitable fallback model in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      output_config: { effort: "medium", format: betaZodOutputFormat(draftSchema(slugs)) },
      messages: [{
        role: "user",
        content: [
          ...images,
          { type: "text", text: `Write the title, description and check list in ${draftLanguage(input.locale ?? "en-CA", notes)}.\n\nCategories:\n${categoryList}\n\nOwner's notes: ${notes || "(none)"}` },
        ],
      }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      await log(response.stop_reason === "refusal" ? "refused" : "failed", response.usage);
      return { ok: false, error: "The assistant couldn't draft this one. Please fill the form yourself." };
    }
    await log("ok", response.usage);
    return { ok: true, draft: tidyDraft(response.parsed_output) };
  } catch (e) {
    await log("failed");
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: "The assistant is busy. Try again in a minute." };
    if (e instanceof Anthropic.AuthenticationError) console.error("listing assistant: bad ANTHROPIC_API_KEY");
    else console.error("listing assistant failed", e);
    return { ok: false, error: "The assistant didn't answer. Please try again or fill the form yourself." };
  }
}
