import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { IntegrationUnavailableError } from "@/modules/integrations/types";
import { syncPayoutStatusByAccount } from "@/modules/payments/connect";
import { stripeConnect } from "@/modules/payments/stripe-client";

/**
 * Stripe event destination for connected accounts (Accounts v2, thin events).
 * Thin events carry no account data: we verify the signature, then re-read the account from
 * Stripe, so replays and out-of-order deliveries always land on Stripe's current state.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_ACCOUNTS_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret) return NextResponse.json({ error: "webhook not configured" }, { status: 503 });
  if (!signature) return NextResponse.json({ error: "missing signature" }, { status: 400 });

  let stripe, sandbox;
  try {
    ({ stripe, sandbox } = stripeConnect());
  } catch (e) {
    if (e instanceof IntegrationUnavailableError) return NextResponse.json({ error: "payments are switched off" }, { status: 503 });
    throw e;
  }

  const body = await request.text();
  let event;
  try {
    event = stripe.parseEventNotification(body, signature, secret);
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }
  if (event.livemode === sandbox) return NextResponse.json({ ignored: "wrong mode" });

  const related = "related_object" in event ? (event.related_object as { id?: string } | null) : null;
  const accountId = typeof related?.id === "string" && related.id.startsWith("acct_") ? related.id : null;
  const db = createSupabaseAdminClient();
  const { data: logged } = await db.from("provider_webhook_events")
    .upsert({ provider: "stripe", event_id: event.id, event_type: event.type, object_ref: accountId, is_sandbox: sandbox },
      { onConflict: "provider,event_id", ignoreDuplicates: true })
    .select("id");
  if (!logged || logged.length === 0) {
    const { data: prior } = await db.from("provider_webhook_events").select("processed_at")
      .eq("provider", "stripe").eq("event_id", event.id).maybeSingle();
    if (prior?.processed_at) return NextResponse.json({ duplicate: true });
  }

  try {
    if (accountId && event.type.startsWith("v2.core.account")) await syncPayoutStatusByAccount(accountId);
    await db.from("provider_webhook_events").update({ processed_at: new Date().toISOString(), error: null })
      .eq("provider", "stripe").eq("event_id", event.id);
    return NextResponse.json({ received: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.from("provider_webhook_events").update({ error: message.slice(0, 500) })
      .eq("provider", "stripe").eq("event_id", event.id);
    // A 500 makes Stripe retry later.
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}
