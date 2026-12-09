import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { syncCheckoutSession } from "@/modules/booking/checkout";
import { getMyOrder } from "@/modules/booking/orders";

/** Stripe's success redirect. Confirms from Stripe's own record of the session, never from the URL alone. */
export async function GET(request: NextRequest, ctx: { params: Promise<{ number: string }> }) {
  const { number } = await ctx.params;
  const user = await requireUser(`/orders/${number}`);
  const order = await getMyOrder(user.id, number);
  if (!order) redirect("/orders");
  const sessionId = request.nextUrl.searchParams.get("session_id");
  if (sessionId && sessionId === order.stripe_checkout_session_id && order.status === "pending_payment") {
    try {
      await syncCheckoutSession(sessionId);
    } catch (e) {
      console.error("checkout sync failed", e);
    }
  }
  redirect(`/orders/${number}`);
}
