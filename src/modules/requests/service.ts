import "server-only";
import { siteUrl } from "@/lib/env";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendEmail, type Recipient } from "@/modules/notifications/email";
import { budgetCents, requestErrorCode, type RequestInput, type Want } from "./schema";

export interface ItemRequest {
  id: string; title: string; details: string; category_slug: string | null; category_en: string | null; category_fr: string | null;
  wants: Want[]; budget_cents: number | null; needed_from: string | null; needed_to: string | null; city: string; postal_prefix: string;
  asker: string | null; offers: number; created_at: string; expires_at: string;
}
export interface ItemRequestDetail extends ItemRequest { status: "open" | "found" | "closed" | "removed" | "expired"; is_mine: boolean }
export interface OfferListing { offer_id: string; share_code: string; note: string; status: "offered" | "declined" | "withdrawn"; created_at: string; is_mine: boolean }

export async function openRequests(f: { q?: string; category?: string; want?: string; city?: string }, limit = 60): Promise<ItemRequest[]> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("open_item_requests", {
    p_q: (f.q ?? "").slice(0, 80), p_category: f.category ?? "", p_want: f.want ?? "", p_city: (f.city ?? "").slice(0, 60), p_limit: limit,
  });
  if (error) throw new Error(`could not load requests: ${error.message}`);
  return (data ?? []) as ItemRequest[];
}

/** Newest open requests for public pages (cached a few minutes; no cookies). */
export async function latestRequests(limit = 6): Promise<ItemRequest[]> {
  "use cache";
  cacheTag("item-requests");
  cacheLife("minutes");
  const { data, error } = await createSupabasePublicClient().rpc("open_item_requests", { p_q: "", p_category: "", p_want: "", p_city: "", p_limit: limit });
  return error ? [] : ((data ?? []) as ItemRequest[]);
}

export async function getRequest(id: string): Promise<ItemRequestDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await (await createSupabaseServerClient()).rpc("item_request", { p_id: id });
  if (error) throw new Error(`could not load request: ${error.message}`);
  return ((data ?? []) as ItemRequestDetail[])[0] ?? null;
}

export async function requestOffers(id: string): Promise<OfferListing[]> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("request_offer_listings", { p_request: id });
  if (error) throw new Error(`could not load answers: ${error.message}`);
  return (data ?? []) as OfferListing[];
}

export async function myRequests(userId: string) {
  const { data, error } = await (await createSupabaseServerClient()).from("item_requests")
    .select("id, title, status, expires_at, created_at, wants").eq("profile_id", userId).neq("status", "removed").order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(`could not load your requests: ${error.message}`);
  return (data ?? []) as { id: string; title: string; status: string; expires_at: string; created_at: string; wants: Want[] }[];
}

/** Open requests a store could answer (its categories, not yet answered by it). */
export async function requestsForStore(orgId: string, limit = 6) {
  const { data } = await (await createSupabaseServerClient()).rpc("requests_for_store", { p_org: orgId, p_limit: limit });
  return (data ?? []) as { id: string; title: string; city: string; wants: Want[]; budget_cents: number | null; created_at: string }[];
}

export async function saveRequest(id: string | null, v: RequestInput): Promise<{ ok: true; id: string } | { ok: false; code: string }> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("save_item_request", {
    p_id: id, p_title: v.title, p_details: v.details, p_category: v.category || null, p_wants: v.wants, p_budget_cents: budgetCents(v.budget),
    p_from: v.from || null, p_to: v.to || null, p_city: v.city, p_postal_code: v.postalCode,
  });
  if (error) {
    const code = requestErrorCode(error.message);
    if (code === "failed") console.error("save_item_request failed", error.message);
    return { ok: false, code };
  }
  return { ok: true, id: data as string };
}

export async function setRequestStatus(id: string, action: "found" | "closed" | "renew"): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("set_item_request_status", { p_id: id, p_action: action });
  return error ? requestErrorCode(error.message) : null;
}

export async function setOfferStatus(offerId: string, status: "declined" | "withdrawn"): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("set_request_offer_status", { p_offer: offerId, p_status: status });
  return error ? requestErrorCode(error.message) : null;
}

/** Offers a listing for a request and emails the person who asked. */
export async function offerListing(requestId: string, productId: string, note: string): Promise<{ ok: true } | { ok: false; code: string }> {
  const { data, error } = await (await createSupabaseServerClient()).rpc("offer_listing_for_request", { p_request: requestId, p_product: productId, p_note: note.slice(0, 300) });
  if (error) {
    const code = error.code === "42501" ? "not_authorized" : requestErrorCode(error.message);
    if (code === "failed") console.error("offer_listing_for_request failed", error.message);
    return { ok: false, code };
  }
  await notifyRequestOffer(data as string);
  return { ok: true };
}

async function notifyRequestOffer(offerId: string) {
  try {
    const db = createSupabaseAdminClient();
    const { data } = await db.rpc("request_offer_facts", { p_offer: offerId });
    const f = ((data ?? []) as { request_id: string; request_title: string; asker: string; listing_title: string; share_code: string; store: string }[])[0];
    if (!f) return;
    const { data: rec } = await db.rpc("email_recipient", { p_profile: f.asker });
    const to = ((rec ?? []) as Recipient[])[0];
    if (!to) return;
    await sendEmail({
      dedupeKey: `request_offer:${offerId}`, to, relatedType: "item_request", relatedId: f.request_id,
      email: { template: "request_offer", requestTitle: f.request_title, listingTitle: f.listing_title, storeName: f.store, url: `${siteUrl()}/requests/${f.request_id}` },
    });
  } catch (e) {
    console.error("request offer email failed", e);
  }
}
