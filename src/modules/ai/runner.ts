import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { modeFromEnv } from "@/modules/integrations/registry";

export const AI_MODEL = "claude-opus-5-5";

export type AgentKey = "concierge" | "pricing" | "vendor_success" | "catalogue"
  // The growth team (src/modules/growth).
  | "orchestrator" | "social" | "content_seo" | "growth" | "matchmaker" | "seller_coach" | "community" | "marketplace";

/** The provider is configured (mode + key). Each agent also needs its switch on (ai_agents). */
export function aiProviderOn(env: Record<string, string | undefined> = process.env): boolean {
  return modeFromEnv(env.ANTHROPIC_MODE) !== "disabled" && Boolean(env.ANTHROPIC_API_KEY?.trim());
}

/** Provider on, agent switched on by staff, autonomy high enough, and under today's limit. */
export async function agentAvailable(key: AgentKey, minAutonomy = 1): Promise<boolean> {
  if (!aiProviderOn() || serviceKeyProblem()) return false;
  const { data } = await createSupabaseAdminClient().rpc("ai_agent_allowed", { p_key: key, p_min_autonomy: minAutonomy });
  return data === true;
}

export type AgentResult<T> = { ok: true; output: T } | { ok: false; error: "off" | "refused" | "failed" };

/**
 * Runs one agent call with structured output, logs it in ai_runs, and never throws. The model
 * only returns data; callers pass that data to deterministic functions that check it.
 */
export async function runAgent<S extends z.ZodType>(input: {
  key: AgentKey; minAutonomy?: number; system: string; prompt: string; schema: S; profileId?: string | null; organizationId?: string | null; maxTokens?: number;
}): Promise<AgentResult<z.infer<S>>> {
  if (!(await agentAvailable(input.key, input.minAutonomy ?? 1))) return { ok: false, error: "off" };
  const db = createSupabaseAdminClient();
  const log = (status: "ok" | "refused" | "failed", usage?: { input_tokens: number; output_tokens: number }, note?: string) =>
    db.from("ai_runs").insert({ agent_key: input.key, profile_id: input.profileId ?? null, organization_id: input.organizationId ?? null, model: AI_MODEL,
      status, input_tokens: usage?.input_tokens ?? null, output_tokens: usage?.output_tokens ?? null, note: note?.slice(0, 500) ?? null });
  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY!.trim(), timeout: 45_000, maxRetries: 1 });
    const response = await client.beta.messages.parse({
      model: AI_MODEL,
      max_tokens: input.maxTokens ?? 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: input.system,
      output_config: { effort: "low", format: betaZodOutputFormat(input.schema) },
      messages: [{ role: "user", content: input.prompt }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      await log(response.stop_reason === "refusal" ? "refused" : "failed", response.usage);
      return { ok: false, error: response.stop_reason === "refusal" ? "refused" : "failed" };
    }
    await log("ok", response.usage);
    return { ok: true, output: response.parsed_output as z.infer<S> };
  } catch (e) {
    console.error(`agent ${input.key} failed`, e);
    await log("failed", undefined, e instanceof Error ? e.message : String(e));
    return { ok: false, error: "failed" };
  }
}
