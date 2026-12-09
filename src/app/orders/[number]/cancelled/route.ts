import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { abandonCheckout } from "@/modules/booking/checkout";
import { getMyOrder } from "@/modules/booking/orders";

/** Customer pressed "back" on Stripe: release the dates or units and return them to the listing. */
export async function GET(_request: NextRequest, ctx: { params: Promise<{ number: string }> }) {
  const { number } = await ctx.params;
  const user = await requireUser(`/orders/${number}`);
  const order = await getMyOrder(user.id, number);
  if (!order) redirect("/orders");
  // An approved request stays open for its 24-hour window: back to the order page to pay later.
  if (order.items.some((it) => it.request)) redirect(`/orders/${number}`);
  if (order.status === "pending_payment") await abandonCheckout(order.id, order.stripe_checkout_session_id);
  const item = order.items[0];
  if (!item?.share_code) redirect(`/orders/${number}`);
  redirect(item.kind === "sale" ? `/l/${item.share_code}?buy_error=cancelled#buy` : `/l/${item.share_code}?booking_error=cancelled#dates`);
}
