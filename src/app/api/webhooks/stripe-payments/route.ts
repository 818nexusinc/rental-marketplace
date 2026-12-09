import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { applyCheckoutSession } from "@/modules/booking/checkout";
import { applyIdentitySession } from "@/modules/trust/identity";
import { IntegrationUnavailableError } from "@/modules/integrations/types";
import { stripeConnect } from "@/modules/payments/stripe-client";

const HANDLED = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.expired"]);
const IDENTITY = new Set(["identity.verification_session.verified", "identity.verification_session.requires_input", "identity.verification_session.canceled"]);

/** Stripe event destination for the platform's own payments (snapshot events). */
export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_PAYMENTS_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret) return NextResponse.json({ error: "webhook not configured" }, { status: 503 });
  if (!signature) return NextResponse.json({ error: "missing signature" }, { status: 400 });

  let stripe: Stripe, sandbox: boolean;
  try {
    ({ stripe, sandbox } = stripeConnect());
  } catch (e) {
    if (e instanceof IntegrationUnavailableError) return NextResponse.json({ error: "payments are switched off" }, { status: 503 });
    throw e;
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }
  if (event.livemode === sandbox) return NextResponse.json({ ignored: "wrong mode" });
  if (!HANDLED.has(event.type) && !IDENTITY.has(event.type)) return NextResponse.json({ ignored: event.type });

  const session = event.data.object as { id: string };
  const db = createSupabaseAdminClient();
  const { data: logged } = await db.from("provider_webhook_events")
    .upsert({ provider: "stripe", event_id: event.id, event_type: event.type, object_ref: session.id, is_sandbox: sandbox },
      { onConflict: "provider,event_id", ignoreDuplicates: true })
    .select("id");
  if (!logged || logged.length === 0) {
    const { data: prior } = await db.from("provider_webhook_events").select("processed_at")
      .eq("provider", "stripe").eq("event_id", event.id).maybeSingle();
    if (prior?.processed_at) return NextResponse.json({ duplicate: true });
  }

  try {
    const outcome = IDENTITY.has(event.type)
      ? await applyIdentitySession(session.id, stripe, sandbox)
      : await applyCheckoutSession(event.data.object as Stripe.Checkout.Session, stripe, sandbox);
    await db.from("provider_webhook_events").update({ processed_at: new Date().toISOString(), error: null })
      .eq("provider", "stripe").eq("event_id", event.id);
    return NextResponse.json({ received: true, outcome });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.from("provider_webhook_events").update({ error: message.slice(0, 500) })
      .eq("provider", "stripe").eq("event_id", event.id);
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}
