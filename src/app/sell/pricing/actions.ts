"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { refuseContact } from "@/modules/messages/guard";
import { rpc, tiersFromForm } from "@/modules/pricing/store-pricing";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";

async function myStore(form: FormData) {
  const user = await requireUser("/sell/pricing");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store || !canManageListings(store.role)) redirect(`/sell/pricing?store=${orgId}&notice=not_allowed`);
  return store;
}
function done(orgId: string, notice: string, handle?: string | null): never {
  updateTag("listings");
  if (handle) updateTag(`storefront:${handle}`);
  revalidatePath("/sell/pricing");
  redirect(`/sell/pricing?store=${orgId}&notice=${notice}`);
}
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function saveStorePricingAction(form: FormData) {
  const store = await myStore(form);
  const weekdays = form.getAll("closedWeekday").map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  const hours = [24, 48, 72].includes(Number(form.get("lateCancelHours"))) ? Number(form.get("lateCancelHours")) : 48;
  const error = await rpc("save_store_pricing", {
    p_org: store.id, p_skip_closed_days: form.get("skipClosedDays") === "on", p_closed_weekdays: weekdays,
    p_bulk_discounts: tiersFromForm(form, "bulk", "min_qty"), p_late_cancel_hours: hours,
  });
  done(store.id, error ?? "saved", store.handle);
}

export async function closedDateAction(form: FormData) {
  const store = await myStore(form);
  const date = String(form.get("date") ?? "");
  if (!ISO.test(date)) done(store.id, "invalid");
  const reason = String(form.get("reason") ?? "").trim().slice(0, 80);
  if (await refuseContact([reason], false, "store")) done(store.id, "contact_blocked");
  const error = await rpc("set_closed_date", { p_org: store.id, p_date: date, p_closed: form.get("closed") !== "false", p_reason: reason });
  done(store.id, error ?? "dates_saved", store.handle);
}

export async function priceRuleAction(form: FormData) {
  const store = await myStore(form);
  const id = String(form.get("id") ?? "");
  if (form.get("delete") === "1") {
    const error = await rpc("delete_price_rule", { p_org: store.id, p_id: id });
    done(store.id, error ?? "rule_deleted", store.handle);
  }
  const starts = String(form.get("starts") ?? "");
  const ends = String(form.get("ends") ?? "");
  const percent = Math.round(Number(form.get("percent")));
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  if (!ISO.test(starts) || !ISO.test(ends) || ends < starts || !percent || percent < -50 || percent > 100 || name.length < 2) done(store.id, "invalid");
  if (await refuseContact([name], false, "store")) done(store.id, "contact_blocked");
  const error = await rpc("save_price_rule", { p_org: store.id, p_id: /^[0-9a-f-]{36}$/.test(id) ? id : null, p_name: name,
    p_starts: starts, p_ends: ends, p_percent: percent, p_category: String(form.get("category") ?? "") });
  done(store.id, error ?? "rule_saved", store.handle);
}
