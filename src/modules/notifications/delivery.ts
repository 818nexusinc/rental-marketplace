import { modeFromEnv } from "@/modules/integrations/registry";
import type { IntegrationMode } from "@/modules/integrations/types";

/**
 * Who may receive email in each mode. Pure, so it can be tested.
 * - disabled: nobody (rows are recorded as "skipped").
 * - sandbox: only addresses on EMAIL_TEST_RECIPIENTS (others "held"), subjects marked [TEST].
 * - production: everyone (needs the founder's approval to switch on).
 */
export interface EmailConfig { mode: IntegrationMode; apiKey: string | null; from: string; testRecipients: Set<string> }

export const DEFAULT_FROM = "Rental Marketplace <onboarding@resend.dev>";

export function emailConfig(env: Record<string, string | undefined> = process.env): EmailConfig {
  const mode = modeFromEnv(env.RESEND_MODE);
  const apiKey = env.RESEND_API_KEY?.trim() || null;
  return {
    mode: mode !== "disabled" && !apiKey ? "disabled" : mode,
    apiKey,
    from: env.EMAIL_FROM?.trim() || DEFAULT_FROM,
    testRecipients: new Set((env.EMAIL_TEST_RECIPIENTS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)),
  };
}

export type Decision = "send" | "held" | "skipped";

export function deliveryDecision(cfg: EmailConfig, to: string): Decision {
  if (cfg.mode === "disabled") return "skipped";
  if (cfg.mode === "sandbox") return cfg.testRecipients.has(to.trim().toLowerCase()) ? "send" : "held";
  return "send";
}
