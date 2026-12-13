"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { startQuoteCheckout } from "@/modules/booking/checkout";
import { withdrawQuote } from "@/modules/booking/quotes";

export async function payQuoteAction(form: FormData): Promise<void> {
  const user = await requireUser("/quotes");
  const id = String(form.get("quoteId") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/quotes");
  if (!user.emailConfirmed) redirect("/quotes?notice=email_unconfirmed");
  const r = await startQuoteCheckout({ quoteId: id, customerId: user.id, customerEmail: user.email, termsAccepted: Boolean(user.termsAcceptedVersion), locale: user.locale });
  if (!r.ok && (r.error === "verification_required" || r.error === "id_required")) redirect(`/account/verify?next=/quotes${r.error === "id_required" ? "&need=id" : ""}`);
  if (!r.ok) redirect(`/quotes?notice=${r.error}`);
  redirect(r.url);
}

export async function withdrawQuoteAction(form: FormData): Promise<void> {
  await requireUser("/quotes");
  const id = String(form.get("quoteId") ?? "");
  const error = /^[0-9a-f-]{36}$/.test(id) ? await withdrawQuote(id) : "failed";
  redirect(`/quotes?notice=${error ?? "withdrawn"}`);
}
