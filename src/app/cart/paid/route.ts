import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { closePaidCart } from "@/modules/booking/cart";
import { syncCheckoutSession } from "@/modules/booking/checkout";

/** Stripe's success redirect for a cart. Confirms from Stripe's record of the session. */
export async function GET(request: NextRequest) {
  const user = await requireUser("/orders");
  const sessionId = request.nextUrl.searchParams.get("session_id");
  if (sessionId && /^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    // Only the customer's own orders can carry this session id (RLS on orders).
    const { data } = await (await createSupabaseServerClient()).from("orders").select("id").eq("stripe_checkout_session_id", sessionId).limit(1);
    if (data?.length) {
      try {
        await syncCheckoutSession(sessionId);
        await closePaidCart(user.id);
      } catch (e) {
        console.error("cart checkout sync failed", e);
      }
    }
  }
  redirect("/orders?paid=cart");
}
