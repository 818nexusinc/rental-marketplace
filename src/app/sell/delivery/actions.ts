"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { saveDeliveryTerms } from "@/modules/booking/delivery";
import { deliverySettingsSchema, toCents } from "@/modules/booking/delivery-schema";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";
import { frMessage } from "@/lib/i18n";

export type DeliveryFormState = { errors?: Record<string, string>; error?: string; done?: boolean };

export async function saveDeliveryAction(_prev: DeliveryFormState, form: FormData): Promise<DeliveryFormState> {
  const user = await requireUser("/sell/delivery");
  const organizationId = String(form.get("organizationId") ?? "");
  const tr = (m: string) => frMessage(m, user.locale);
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === organizationId);
  if (!store || !canManageListings(store.role)) return { error: tr("Only the store's owner or a manager can change delivery.") };
  const blank = (k: string) => { const v = form.get(k); return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined; };
  const parsed = deliverySettingsSchema.safeParse({
    offers: form.get("offers") === "on", feeDollars: blank("fee"), perKmDollars: blank("perKm"), radiusKm: blank("radiusKm"), cities: blank("cities"),
  });
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= tr(i.message);
    return { errors };
  }
  const v = parsed.data;
  const problem = await saveDeliveryTerms(store.id, {
    offers: v.offers, feeCents: toCents(v.feeDollars), perKmCents: toCents(v.perKmDollars), radiusKm: v.radiusKm ?? null, cities: v.cities,
  });
  if (problem) return { error: tr(problem.includes("area_required") ? "List the towns you deliver to, or a distance." : "Delivery settings didn't save. Please try again.") };
  revalidatePath("/sell/delivery");
  return { done: true };
}
