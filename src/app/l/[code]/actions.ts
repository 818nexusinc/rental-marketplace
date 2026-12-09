"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { startRentalCheckout, startSaleCheckout } from "@/modules/booking/checkout";
import { claimGiveaway } from "@/modules/booking/giveaways";
import { parseFulfilmentChoice } from "@/modules/booking/delivery-schema";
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
  const choice = parseFulfilmentChoice(form);
  if (choice.method === "invalid") redirect(back({ booking_error: "invalid_address" }));
  const result = await startRentalCheckout({
    customerId: user.id, customerEmail: user.email, termsAccepted: Boolean(user.termsAcceptedVersion), locale: lang === "fr" ? "fr-CA" : user.locale, shareCode: code, start, end,
    delivery: choice.method === "delivery" ? choice.address : null,
  });
  if (!result.ok && (result.error === "verification_required" || result.error === "id_required")) redirect(`/account/verify?next=${encodeURIComponent(back({}))}${result.error === "id_required" ? "&need=id" : ""}`);
  if (!result.ok) redirect(back({ booking_error: result.error }));
  redirect(result.url);
}

/** "Buy now" (pick-up or delivery): signs the customer in if needed, holds the units and sends them to Stripe. */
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
  const choice = parseFulfilmentChoice(form);
  if (choice.method === "invalid") redirect(back({ buy_error: "invalid_address" }));
  const result = await startSaleCheckout({
    customerId: user.id, customerEmail: user.email, termsAccepted: Boolean(user.termsAcceptedVersion), locale: lang === "fr" ? "fr-CA" : user.locale, shareCode: code, quantity,
    delivery: choice.method === "delivery" ? choice.address : null,
  });
  if (!result.ok && (result.error === "verification_required" || result.error === "id_required")) redirect(`/account/verify?next=${encodeURIComponent(back({}))}${result.error === "id_required" ? "&need=id" : ""}`);
  if (!result.ok) redirect(back({ buy_error: result.error }));
  redirect(result.url);
}

/** "Claim it": free giveaway, no payment. Signs the person in if needed and keeps the item for them. */
export async function claimFree(form: FormData): Promise<void> {
  const code = String(form.get("code") ?? "");
  const lang = form.get("lang") === "fr" ? "fr" : null;
  if (!isShareCode(code)) redirect("/browse");
  const back = (extra: Record<string, string>) => {
    const qs = new URLSearchParams({ ...(lang ? { lang } : {}), ...extra }).toString();
    return `/l/${code}${qs ? `?${qs}` : ""}#claim`;
  };
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(back({}))}`);
  if (!user.emailConfirmed) redirect(back({ claim_error: "email_unconfirmed" }));
  const result = await claimGiveaway({ customerId: user.id, termsAccepted: Boolean(user.termsAcceptedVersion), shareCode: code });
  if (!result.ok && result.error === "verification_required") redirect(`/account/verify?next=${encodeURIComponent(back({}))}`);
  if (!result.ok) redirect(back({ claim_error: result.error }));
  redirect(`/orders/${result.orderNumber}`);
}
