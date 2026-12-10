"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { blockDates, cancelBlock, isBlockKind } from "@/modules/inventory/blocks";
import { listMyOrganizations } from "@/modules/vendors/service";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function memberOf(form: FormData) {
  const user = await requireUser("/sell/calendar");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store) redirect("/sell/calendar");
  return store;
}

export async function blockAction(form: FormData): Promise<void> {
  const store = await memberOf(form);
  const back = (n: string) => redirect(`/sell/calendar?store=${store.id}&notice=${n}`);
  const productId = String(form.get("productId") ?? "");
  const from = String(form.get("from") ?? "");
  const to = String(form.get("to") ?? "") || from;
  const quantity = Number(form.get("quantity") ?? 1);
  const kind = form.get("kind");
  const amount = String(form.get("amount") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/.test(productId) || !DAY.test(from) || !DAY.test(to) || !isBlockKind(kind)) back("invalid_dates");
  const amountCents = amount ? Math.round(Number(amount.replace(",", ".")) * 100) : null;
  if (amountCents != null && (!Number.isFinite(amountCents) || amountCents < 0)) back("invalid_amount");
  const error = await blockDates({ productId, from, to, quantity: Number.isInteger(quantity) ? quantity : 1, kind: kind as never,
    customerName: String(form.get("customerName") ?? "").slice(0, 120), amountCents, note: String(form.get("note") ?? "").slice(0, 500) });
  updateTag("listings");
  revalidatePath("/sell/calendar");
  back(error ?? "blocked");
}

export async function cancelBlockAction(form: FormData): Promise<void> {
  const store = await memberOf(form);
  const id = String(form.get("blockId") ?? "");
  const error = /^[0-9a-f-]{36}$/.test(id) ? await cancelBlock(id) : "failed";
  updateTag("listings");
  revalidatePath("/sell/calendar");
  redirect(`/sell/calendar?store=${store.id}&notice=${error ?? "unblocked"}`);
}
