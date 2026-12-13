import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { blockedKinds, contactViolations, type ContactKind } from "./safety";

export type BlockContext = "message" | "quote" | "return" | "review" | "rating" | "inspection" | "automation" | "listing" | "store" | "profile" | "request";

async function record(context: BlockContext, kinds: ContactKind[]) {
  try {
    await (await createSupabaseServerClient()).rpc("record_blocked_text", { p_context: context, p_kinds: kinds });
  } catch (e) {
    console.error("could not record blocked text", e);
  }
}

/** Checks text before saving. Returns the kinds found (and counts the attempt), or null if fine. */
export async function refuseContact(texts: (string | null | undefined)[], strict: boolean, context: BlockContext): Promise<ContactKind[] | null> {
  const kinds = [...new Set(texts.flatMap((t) => (t ? contactViolations(t, strict) : [])))];
  if (kinds.length === 0) return null;
  await record(context, kinds);
  return kinds;
}

/** For a database refusal that got past the early check: counts it and returns the kinds. */
export async function refusedByDatabase(error: { message?: string; details?: string | null } | null | undefined, context: BlockContext): Promise<ContactKind[] | null> {
  const kinds = blockedKinds(error);
  if (!kinds) return null;
  await record(context, kinds);
  return kinds.length ? kinds : ["contact"];
}
