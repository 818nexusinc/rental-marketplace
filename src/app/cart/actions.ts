"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { removeFromCart, startCartCheckout } from "@/modules/booking/cart";

export async function removeAction(form: FormData): Promise<void> {
  await requireUser("/cart");
  const id = String(form.get("itemId") ?? "");
  if (/^[0-9a-f-]{36}$/.test(id)) await removeFromCart(id);
  revalidatePath("/cart");
  redirect("/cart");
}

export async function checkoutAction(form: FormData): Promise<void> {
  const user = await requireUser("/cart");
  if (!user.emailConfirmed) redirect("/cart?notice=email_unconfirmed");
  const signedName = form.get("agree") === "on" ? String(form.get("signedName") ?? "").slice(0, 120) : null;
  const promoCode = String(form.get("promo") ?? "").slice(0, 20) || null;
  const r = await startCartCheckout({ customerId: user.id, customerEmail: user.email, termsAccepted: Boolean(user.termsAcceptedVersion), locale: user.locale, signedName, promoCode });
  if (!r.ok && (r.error === "verification_required" || r.error === "id_required")) redirect(`/account/verify?next=${encodeURIComponent("/cart")}${r.error === "id_required" ? "&need=id" : ""}`);
  if (!r.ok) redirect(`/cart?notice=${r.error}${r.item ? `&item=${encodeURIComponent(r.item.slice(0, 80))}` : ""}`);
  redirect(r.url);
}
