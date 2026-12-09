"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { checkIn, handOver, respondToRequest } from "@/modules/booking/handover";
import { completeSalePickup } from "@/modules/booking/sales";
import { vendorCancelBooking } from "@/modules/booking/cancellations";
import { releaseGiveaway } from "@/modules/booking/giveaways";

const UUID = /^[0-9a-f-]{36}$/;

export async function handOverAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/orders");
  const store = String(form.get("store") ?? "");
  const bookingId = String(form.get("bookingId") ?? "");
  if (!UUID.test(bookingId)) redirect(`/sell/orders?store=${encodeURIComponent(store)}`);
  const r = await handOver(user.id, bookingId);
  redirect(`/sell/orders?store=${encodeURIComponent(store)}&notice=${r.ok ? r.message : r.error}`);
}

export async function checkInAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/orders");
  const store = String(form.get("store") ?? "");
  const bookingId = String(form.get("bookingId") ?? "");
  const condition = form.get("condition") === "problem" ? "problem" : "ok";
  const note = String(form.get("note") ?? "");
  if (!UUID.test(bookingId)) redirect(`/sell/orders?store=${encodeURIComponent(store)}`);
  const r = await checkIn(user.id, bookingId, condition, note);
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
