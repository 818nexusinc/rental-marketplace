"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { startRentalCheckout, startSaleCheckout } from "@/modules/booking/checkout";
import { isShareCode } from "@/modules/sharing/links";

/** "Book and pay": signs the customer in if needed, holds the dates and sends them to Stripe. */
export async function bookRental(form: FormData): Promise<void> {
  const code = String(form.get("code") ?? "");
  const start = String(form.get("start") ?? "");
  const end = String(form.get("end") ?? "");
  const lang = form.get("lang") === "fr" ? "fr" : null;
  if (!isShareCode(code)) redirect("/browse");
  const back = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ start, end, ...(lang ? { lang } : {}), ...extra });
    return `/l/${code}?${q.toString()}#dates`;
  };
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(back({}))}`);
  if (!user.emailConfirmed) redirect(back({ booking_error: "email_unconfirmed" }));
  const result = await startRentalCheckout({
    customerId: user.id, customerEmail: user.email, termsAccepted: Boolean(user.termsAcceptedVersion), locale: lang === "fr" ? "fr-CA" : user.locale, shareCode: code, start, end,
  });
  if (!result.ok && result.error === "verification_required") redirect(`/account/verify?next=${encodeURIComponent(back({}))}`);
  if (!result.ok) redirect(back({ booking_error: result.error }));
  redirect(result.url);
}

/** "Buy now" for pick-up: signs the customer in if needed, holds the units and sends them to Stripe. */
export async function buyNow(form: FormData): Promise<void> {
  const code = String(form.get("code") ?? "");
  const quantity = Number(form.get("quantity") ?? "1");
  const lang = form.get("lang") === "fr" ? "fr" : null;
  if (!isShareCode(code)) redirect("/browse");
  const back = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ ...(lang ? { lang } : {}), ...extra });
    const qs = q.toString();
    return `/l/${code}${qs ? `?${qs}` : ""}#buy`;
  };
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(back({}))}`);
  if (!user.emailConfirmed) redirect(back({ buy_error: "email_unconfirmed" }));
  const result = await startSaleCheckout({
    customerId: user.id, customerEmail: user.email, termsAccepted: Boolean(user.termsAcceptedVersion), locale: lang === "fr" ? "fr-CA" : user.locale, shareCode: code, quantity,
  });
  if (!result.ok && result.error === "verification_required") redirect(`/account/verify?next=${encodeURIComponent(back({}))}`);
  if (!result.ok) redirect(back({ buy_error: result.error }));
  redirect(result.url);
}
