"use server";

import { redirect } from "next/navigation";
import { requireUser, safeNext } from "@/lib/auth";
import { saveMyHomeAddress } from "@/modules/trust/address";
import { homeAddressSchema } from "@/modules/trust/address-schema";

export type AddressState = { error?: string; field?: string };

export async function saveAddressAction(_prev: AddressState, form: FormData): Promise<AddressState> {
  await requireUser("/account/address");
  const parsed = homeAddressSchema.safeParse({
    line1: form.get("line1") ?? "", line2: form.get("line2") ?? "", city: form.get("city") ?? "",
    province: form.get("province") ?? "", postalCode: form.get("postalCode") ?? "",
  });
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    const code = field === "postalCode" ? "invalid_postal_code" : field === "province" ? "invalid_province" : field === "city" ? "invalid_city" : "invalid_line1";
    return { error: code, field };
  }
  const error = await saveMyHomeAddress(parsed.data);
  if (error) return { error };
  const next = safeNext(String(form.get("next") ?? ""), "");
  redirect(`/account/verify?saved=address${next ? `&next=${encodeURIComponent(next)}` : ""}`);
}
