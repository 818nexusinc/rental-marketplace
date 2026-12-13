import "server-only";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import type { Locale } from "@/modules/sharing/format";
import { deliveryDecision, emailConfig } from "./delivery";
import { renderEmail, type EmailOverride, type EmailTemplate } from "./templates";
import { cacheLife, cacheTag } from "next/cache";

export interface Recipient { profile_id: string | null; email: string; display_name: string; locale: string }

/**
 * Records one email and sends it when the mode allows. Never throws: a notification problem
 * must not undo or block the order action that triggered it. The dedupe key makes repeats
 * (webhook retries, page reloads) no-ops.
 */
export async function sendEmail(input: {
  dedupeKey: string; to: Recipient; email: EmailTemplate; relatedType?: string; relatedId?: string;
}): Promise<void> {
  try {
    if (serviceKeyProblem()) return;
    const cfg = emailConfig();
    const locale: Locale = input.to.locale === "fr-CA" ? "fr-CA" : "en-CA";
    const sandbox = cfg.mode !== "production";
    const rendered = renderEmail(input.email, locale, { sandbox, override: await emailOverride(input.email.template, locale) });
    const db = createSupabaseAdminClient();
    const { data: row, error } = await db.from("email_messages").insert({
      dedupe_key: input.dedupeKey, template: input.email.template, to_profile_id: input.to.profile_id, to_email: input.to.email,
      locale, subject: rendered.subject, related_type: input.relatedType ?? null, related_id: input.relatedId ?? null, is_sandbox: sandbox,
    }).select("id").single();
    if (error) {
      if (error.code !== "23505") console.error("email log failed", error.message); // 23505: already sent for this key
      return;
    }
    const decision = deliveryDecision(cfg, input.to.email);
    if (decision !== "send") {
      await db.from("email_messages").update({ status: decision, error: decision === "held" ? "test mode: not on EMAIL_TEST_RECIPIENTS" : "email is off (RESEND_MODE)" }).eq("id", row.id);
      return;
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": row.id },
      body: JSON.stringify({ from: cfg.from, to: [input.to.email], subject: rendered.subject, html: rendered.html, text: rendered.text,
        tags: [{ name: "template", value: input.email.template }] }),
      signal: AbortSignal.timeout(8000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    await db.from("email_messages").update(res.ok
      ? { status: "sent", provider_message_id: body.id ?? null, attempts: 1, sent_at: new Date().toISOString() }
      : { status: "failed", attempts: 1, error: `${res.status} ${body.name ?? ""} ${body.message ?? ""}`.trim().slice(0, 500) }).eq("id", row.id);
  } catch (e) {
    console.error("email failed", e);
  }
}

/** Staff wording override for a template (Admin → Marketing), cached. */
async function emailOverride(template: string, locale: Locale): Promise<EmailOverride | null> {
  "use cache";
  cacheTag("email-overrides");
  cacheLife("hours");
  const { data } = await createSupabaseAdminClient().from("email_template_overrides").select("subject_en, subject_fr, intro_en, intro_fr").eq("template", template).maybeSingle();
  if (!data) return null;
  return locale === "fr-CA" ? { subject: data.subject_fr, intro: data.intro_fr } : { subject: data.subject_en, intro: data.intro_en };
}
