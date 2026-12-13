"use server";

import { refuseContact } from "@/modules/messages/guard";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { checkIn, handOver, respondToRequest } from "@/modules/booking/handover";
import { completeSalePickup } from "@/modules/booking/sales";
import { vendorCancelBooking } from "@/modules/booking/cancellations";
import { addInspectionPhoto } from "@/modules/booking/inspections";
import { releaseGiveaway } from "@/modules/booking/giveaways";
import { frMessage } from "@/lib/i18n";
import { rateCustomer } from "@/modules/trust/customer-ratings";
import { startStoreRefund } from "@/modules/booking/store-refunds";
import { dollarsToCents } from "@/modules/booking/refund-amount";

const UUID = /^[0-9a-f-]{36}$/;

export async function handOverAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/orders");
  const store = String(form.get("store") ?? "");
  const bookingId = String(form.get("bookingId") ?? "");
  if (!UUID.test(bookingId)) redirect(`/sell/orders?store=${encodeURIComponent(store)}`);
  const r = await handOver(user.id, bookingId, checklistFrom(form));
  redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=${r.ok ? r.message : r.error}`);
}

export async function checkInAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/orders");
  const store = String(form.get("store") ?? "");
  const bookingId = String(form.get("bookingId") ?? "");
  const condition = form.get("condition") === "problem" ? "problem" : "ok";
  const note = String(form.get("note") ?? "");
  if (!UUID.test(bookingId)) redirect(`/sell/orders?store=${encodeURIComponent(store)}`);
  if (await refuseContact([note], true, "inspection")) redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=contact_blocked`);
  const r = await checkIn(user.id, bookingId, condition, note, checklistFrom(form));
  redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=${r.ok ? r.message : r.error}`);
}

export async function salePickupAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/orders");
  const store = String(form.get("store") ?? "");
  const fulfilmentId = String(form.get("fulfilmentId") ?? "");
  if (!UUID.test(fulfilmentId)) redirect(`/sell/orders?store=${encodeURIComponent(store)}`);
  const r = await completeSalePickup(user.id, fulfilmentId);
  redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=${r.ok ? r.message : r.error}`);
}

export async function releaseGiveawayAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/orders");
  const store = String(form.get("store") ?? "");
  const fulfilmentId = String(form.get("fulfilmentId") ?? "");
  if (!UUID.test(fulfilmentId)) redirect(`/sell/orders?store=${encodeURIComponent(store)}`);
  const ok = await releaseGiveaway(user.id, fulfilmentId, "giver");
  redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=${ok ? "claim_released" : "sale_not_waiting"}`);
}

export async function respondRequestAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/orders");
  const store = String(form.get("store") ?? "");
  const bookingId = String(form.get("bookingId") ?? "");
  if (!UUID.test(bookingId)) redirect(`/sell/orders?store=${encodeURIComponent(store)}`);
  const notice = await respondToRequest(user.id, bookingId, form.get("answer") === "approve", String(form.get("note") ?? ""));
  redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=${notice}`);
}

export async function vendorCancelAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/orders");
  const store = String(form.get("store") ?? "");
  const bookingId = String(form.get("bookingId") ?? "");
  if (!UUID.test(bookingId)) redirect(`/sell/orders?store=${encodeURIComponent(store)}`);
  const r = await vendorCancelBooking(user.id, bookingId, String(form.get("reason") ?? ""));
  redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=${r.ok ? "vendor_cancelled" : "cancel_failed"}`);
}

/** One condition photo per call (already resized in the browser). */
export async function uploadInspectionPhoto(form: FormData): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const user = await requireUser("/sell/orders");
  const bookingId = String(form.get("bookingId") ?? "");
  const stage = form.get("stage") === "return" ? "return" : "customer_receipt";
  const file = form.get("photo");
  const locale = user.locale;
  if (!UUID.test(bookingId) || !(file instanceof Blob)) return { ok: false, error: frMessage("Choose a photo.", locale) };
  const r = await addInspectionPhoto(user.id, bookingId, stage, new Uint8Array(await file.arrayBuffer()));
  return r.ok ? r : { ok: false, error: frMessage(r.error, locale) };
}

/** Rate the customer of a completed order, 1 to 5, with an optional private note. */
export async function rateCustomerAction(form: FormData): Promise<void> {
  await requireUser("/sell/orders");
  const store = String(form.get("store") ?? "");
  const order = String(form.get("order") ?? "");
  const rating = Number(form.get("rating"));
  const note = String(form.get("note") ?? "").slice(0, 500);
  if (!UUID.test(store) || !/^RM-[0-9A-F]{10}$/.test(order)) redirect(`/sell/orders?store=${encodeURIComponent(store)}`);
  if (await refuseContact([note], true, "rating")) redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=contact_blocked`);
  const problem = await rateCustomer(store, order, rating, note);
  redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=${problem ? (problem === "invalid_rating" ? "rating_missing" : "rating_failed") : "rated"}`);
}

export async function storeRefundAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/orders");
  const store = String(form.get("store") ?? "");
  const order = String(form.get("order") ?? "");
  if (!UUID.test(store) || !/^RM-[0-9A-F]{10}$/.test(order)) redirect(`/sell/orders?store=${encodeURIComponent(store)}`);
  const cents = dollarsToCents(String(form.get("amount") ?? ""));
  const notice = cents === null
    ? "store_refund_too_much"
    : await startStoreRefund(user.id, store, order, cents, String(form.get("reason") ?? "").slice(0, 400));
  redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=${notice}`);
}

/** Which checklist lines were ticked ("check_<n>" = on), by line number. */
function checklistFrom(form: FormData): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (let i = 0; i < 20; i++) out[String(i)] = form.get(`check_${i}`) === "on";
  return out;
}
