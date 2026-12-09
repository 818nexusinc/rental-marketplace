import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { abandonCheckout } from "@/modules/booking/checkout";
import { getMyOrder } from "@/modules/booking/orders";

/** Customer pressed "back" on Stripe: release the dates and return them to the listing. */
export async function GET(_request: NextRequest, ctx: { params: Promise<{ number: string }> }) {
  const { number } = await ctx.params;
  const user = await requireUser(`/orders/${number}`);
  const order = await getMyOrder(user.id, number);
  if (!order) redirect("/orders");
  if (order.status === "pending_payment") await abandonCheckout(order.id, order.stripe_checkout_session_id);
  const code = order.items[0]?.share_code;
  redirect(code ? `/l/${code}?booking_error=cancelled#dates` : `/orders/${number}`);
}
