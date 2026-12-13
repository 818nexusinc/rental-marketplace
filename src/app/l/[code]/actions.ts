"use server";

import { addonChoices } from "@/modules/booking/rental-extras";

import { refuseContact } from "@/modules/messages/guard";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { startRentalCheckout, startSaleCheckout } from "@/modules/booking/checkout";
import { claimGiveaway } from "@/modules/booking/giveaways";
import { addToCart } from "@/modules/booking/cart";
import { requestQuote } from "@/modules/booking/quotes";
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
    addons: addonChoices(form),
    signedName: form.get("agree") === "on" ? String(form.get("signedName") ?? "").slice(0, 120) : null,
    agreementSha: String(form.get("agreementSha") ?? "") || null,
    promoCode: String(form.get("promo") ?? "").slice(0, 20) || null,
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
    promoCode: String(form.get("promo") ?? "").slice(0, 20) || null,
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

/** "Add to cart" from the dates box or the Buy box: keeps it for a single checkout later. */
export async function addToCartAction(form: FormData): Promise<void> {
  const code = String(form.get("code") ?? "");
  const kind = form.get("kind") === "sale" ? "sale" : "rent";
  const lang = form.get("lang") === "fr" ? "fr" : null;
  if (!isShareCode(code)) redirect("/browse");
  const start = String(form.get("start") ?? "");
  const end = String(form.get("end") ?? "");
  const back = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ ...(kind === "rent" ? { start, end } : {}), ...(lang ? { lang } : {}), ...extra });
    return `/l/${code}?${q.toString()}${kind === "rent" ? "#dates" : "#buy"}`;
  };
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(back({}))}`);
  const error = await addToCart(user.id, { shareCode: code, offerType: kind, start, end, quantity: Number(form.get("quantity") ?? "1") });
  if (error) redirect(back(kind === "rent" ? { booking_error: error } : { buy_error: error }));
  redirect(`/cart${lang ? "?lang=fr" : ""}`);
}

/** "Ask for a quote": several units or special terms; the store answers with a price. */
export async function requestQuoteAction(form: FormData): Promise<void> {
  const code = String(form.get("code") ?? "");
  const lang = form.get("lang") === "fr" ? "fr" : null;
  if (!isShareCode(code)) redirect("/browse");
  const back = (extra: Record<string, string>) => `/l/${code}?${new URLSearchParams({ ...(lang ? { lang } : {}), ...extra }).toString()}#quote`;
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(back({}))}`);
  if (await refuseContact([String(form.get("business") ?? ""), String(form.get("message") ?? "")], true, "quote")) redirect(back({ quote_error: "contact_blocked" }));
  const error = await requestQuote({
    shareCode: code, quantity: Number(form.get("quantity") ?? "1"), start: String(form.get("start") ?? ""), end: String(form.get("end") ?? ""),
    business: String(form.get("business") ?? "").slice(0, 120), message: String(form.get("message") ?? "").slice(0, 1000),
  });
  if (error) redirect(back({ quote_error: error }));
  redirect(`/quotes${lang ? "?lang=fr" : ""}`);
}
