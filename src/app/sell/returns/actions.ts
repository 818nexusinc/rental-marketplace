"use server";

import { refuseContact } from "@/modules/messages/guard";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { answerSaleReturn, isReturnWindow, setReturnPolicy } from "@/modules/booking/sale-returns";
import { startStoreRefund, storeRefundable } from "@/modules/booking/store-refunds";
import { listMyOrganizations } from "@/modules/vendors/service";

async function myStore(form: FormData) {
  const user = await requireUser("/sell/returns");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store) redirect("/sell/returns");
  return { user, store };
}
const back = (orgId: string, notice: string) => redirect(`/sell/returns?store=${orgId}&notice=${notice}`);

export async function policyAction(form: FormData): Promise<void> {
  const { store } = await myStore(form);
  const days = Number(form.get("days"));
  if (!isReturnWindow(days)) back(store.id, "invalid_days");
  const note = String(form.get("note") ?? "").trim().slice(0, 300);
  if (await refuseContact([note], false, "store")) back(store.id, "contact_blocked");
  const error = await setReturnPolicy(store.id, days as never, note);
  revalidatePath("/sell/returns");
  back(store.id, error ?? "policy_saved");
}

export async function answerAction(form: FormData): Promise<void> {
  const { store } = await myStore(form);
  const id = String(form.get("requestId") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) back(store.id, "failed");
  const accept = form.get("accept") === "1";
  const note = String(form.get("note") ?? "").trim().slice(0, 1000);
  if (await refuseContact([note], true, "return")) back(store.id, "contact_blocked");
  const error = await answerSaleReturn(id, accept, note);
  revalidatePath("/sell/returns");
  back(store.id, error ?? (accept ? "accepted" : "declined"));
}

/** The item is back: refund what's left on the order (owner only; same path as other store refunds). */
export async function refundReturnAction(form: FormData): Promise<void> {
  const { user, store } = await myStore(form);
  const order = String(form.get("order") ?? "");
  if (!/^RM-[0-9A-F]{10}$/.test(order)) back(store.id, "failed");
  const left = (await storeRefundable(store.id, [order])).get(order);
  if (!left || left.refundable_cents < 1) back(store.id, "store_refund_not_allowed");
  const notice = await startStoreRefund(user.id, store.id, order, left!.refundable_cents, "Item returned");
  revalidatePath("/sell/returns");
  back(store.id, notice);
}
