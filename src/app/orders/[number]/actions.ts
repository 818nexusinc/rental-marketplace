"use server";

import { refuseContact } from "@/modules/messages/guard";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { abandonCheckout, payApprovedRequest } from "@/modules/booking/checkout";
import { cancelMyOrder } from "@/modules/booking/cancellations";
import { releaseGiveaway } from "@/modules/booking/giveaways";
import { getMyOrder } from "@/modules/booking/orders";
import { submitReview } from "@/modules/reviews/reviews";
import { addInspectionPhoto } from "@/modules/booking/inspections";
import { frMessage } from "@/lib/i18n";
import { reviewSchema } from "@/modules/reviews/schema";
import { requestSaleReturn, withdrawSaleReturn } from "@/modules/booking/sale-returns";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { runAutomations } from "@/modules/vendors/automations";

/** The claimer can't pick up a giveaway after all: give it back so someone else can claim it. */
export async function cancelClaimAction(form: FormData): Promise<void> {
  const order = String(form.get("order") ?? "");
  const fulfilmentId = String(form.get("fulfilmentId") ?? "");
  if (!/^RM-[0-9A-F]{10}$/.test(order)) redirect("/orders");
  const user = await requireUser(`/orders/${order}`);
  if (/^[0-9a-f-]{36}$/.test(fulfilmentId)) await releaseGiveaway(user.id, fulfilmentId, "claimer");
  redirect(`/orders/${order}`);
}

const ORDER = /^RM-[0-9A-F]{10}$/;

/** Pay for a booking request the vendor approved. */
export async function payRequestAction(form: FormData): Promise<void> {
  const order = String(form.get("order") ?? "");
  if (!ORDER.test(order)) redirect("/orders");
  const user = await requireUser(`/orders/${order}`);
  const r = await payApprovedRequest({ customerId: user.id, customerEmail: user.email, locale: user.locale, orderNumber: order });
  redirect(r.ok ? r.url : `/orders/${order}?pay_error=${r.error}`);
}

/** Withdraw a booking request (before or after approval, as long as it isn't paid). */
export async function cancelRequestAction(form: FormData): Promise<void> {
  const order = String(form.get("order") ?? "");
  if (!ORDER.test(order)) redirect("/orders");
  const user = await requireUser(`/orders/${order}`);
  const o = await getMyOrder(user.id, order);
  if (o && o.status === "pending_payment" && o.items.some((it) => it.request)) {
    await abandonCheckout(o.id, o.stripe_checkout_session_id);
  }
  redirect(`/orders/${order}`);
}

/** The renter or buyer cancels a paid order; the refund follows the cancellation policy. */
export async function cancelOrderAction(form: FormData): Promise<void> {
  const order = String(form.get("order") ?? "");
  if (!ORDER.test(order)) redirect("/orders");
  const user = await requireUser(`/orders/${order}`);
  const o = await getMyOrder(user.id, order);
  if (!o) redirect("/orders");
  const r = await cancelMyOrder(user.id, o.id, String(form.get("reason") ?? ""));
  redirect(r.ok ? `/orders/${order}` : `/orders/${order}?cancel_error=${r.error}`);
}

export type ReviewFormState = { error?: string; done?: boolean };

/** Customer's review of the store after a completed order. */
export async function submitReviewAction(_prev: ReviewFormState, form: FormData): Promise<ReviewFormState> {
  const orderNumber = String(form.get("order") ?? "");
  if (!ORDER.test(orderNumber)) return { error: "failed" };
  const user = await requireUser(`/orders/${orderNumber}`);
  const order = await getMyOrder(user.id, orderNumber);
  if (!order) return { error: "not_your_order" };
  const parsed = reviewSchema.safeParse({ rating: form.get("rating"), body: form.get("body") ?? "" });
  if (!parsed.success) return { error: "invalid_rating" };
  const r = await submitReview(order.id, parsed.data.rating, parsed.data.body);
  if (!r.ok) return { error: r.error };
  updateTag("reviews");
  return { done: true };
}

/** The renter's own condition photo (already resized in the browser). The database checks it's their order. */
export async function uploadRenterPhoto(form: FormData): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const user = await requireUser("/orders");
  const bookingId = String(form.get("bookingId") ?? "");
  const stage = form.get("stage") === "return" ? "return" : "customer_receipt";
  const file = form.get("photo");
  if (!/^[0-9a-f-]{36}$/.test(bookingId) || !(file instanceof Blob)) return { ok: false, error: frMessage("Choose a photo.", user.locale) };
  const r = await addInspectionPhoto(user.id, bookingId, stage, new Uint8Array(await file.arrayBuffer()), "renter");
  return r.ok ? r : { ok: false, error: frMessage(r.error, user.locale) };
}

export async function requestReturnAction(form: FormData): Promise<void> {
  const order = String(form.get("order") ?? "");
  if (!ORDER.test(order)) redirect("/orders");
  await requireUser(`/orders/${order}`);
  const reason = String(form.get("reason") ?? "").trim().slice(0, 1000);
  if (await refuseContact([reason], true, "return")) redirect(`/orders/${order}?return=contact_blocked`);
  const error = await requestSaleReturn(order, reason);
  if (!error) {
    const { data } = await (await createSupabaseServerClient()).from("orders").select("id").eq("order_number", order).maybeSingle();
    if (data?.id) await runAutomations(data.id as string, "sale_return_requested");
  }
  redirect(`/orders/${order}?return=${error ?? "requested"}`);
}

export async function withdrawReturnAction(form: FormData): Promise<void> {
  const order = String(form.get("order") ?? "");
  const id = String(form.get("requestId") ?? "");
  if (!ORDER.test(order) || !/^[0-9a-f-]{36}$/.test(id)) redirect("/orders");
  await requireUser(`/orders/${order}`);
  const error = await withdrawSaleReturn(id);
  redirect(`/orders/${order}?return=${error ?? "withdrawn"}`);
}
