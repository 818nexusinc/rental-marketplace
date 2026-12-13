"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { refuseContact } from "@/modules/messages/guard";
import { REQUEST_ERRORS, requestSchema, WANTS } from "@/modules/requests/schema";
import { offerListing, saveRequest, setOfferStatus, setRequestStatus } from "@/modules/requests/service";

export interface RequestFormState { error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string | string[]> }

const msg = (code: string, fr: boolean) => (REQUEST_ERRORS[code] ?? REQUEST_ERRORS.failed)[fr ? 1 : 0];
const id = (v: FormDataEntryValue | null) => { const s = String(v ?? ""); return /^[0-9a-f-]{36}$/i.test(s) ? s : ""; };

export async function saveRequestAction(_: RequestFormState, f: FormData): Promise<RequestFormState> {
  const user = await requireUser("/requests/new");
  const fr = user.locale === "fr-CA";
  const raw = {
    title: String(f.get("title") ?? ""), details: String(f.get("details") ?? ""), category: String(f.get("category") ?? ""),
    wants: f.getAll("wants").map(String).filter((w) => (WANTS as readonly string[]).includes(w)),
    budget: String(f.get("budget") ?? ""), from: String(f.get("from") ?? ""), to: String(f.get("to") ?? ""),
    city: String(f.get("city") ?? ""), postalCode: String(f.get("postalCode") ?? ""),
  };
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
    return { fieldErrors, values: raw };
  }
  if (await refuseContact([raw.title, raw.details, raw.city], false, "request")) return { error: msg("contact_details_blocked", fr), values: raw };
  const r = await saveRequest(id(f.get("id")) || null, parsed.data);
  if (!r.ok) return { error: msg(r.code, fr), values: raw };
  updateTag("item-requests");
  redirect(`/requests/${r.id}?notice=saved`);
}

export async function requestStatusAction(f: FormData) {
  await requireUser("/requests/mine");
  const rid = id(f.get("id"));
  const action = String(f.get("action"));
  const err = action === "found" || action === "closed" || action === "renew" ? await setRequestStatus(rid, action) : "failed";
  updateTag("item-requests");
  redirect(`/requests/${rid}?notice=${err ?? `status_${action}`}`);
}

export async function offerStatusAction(f: FormData) {
  await requireUser("/requests");
  const rid = id(f.get("request"));
  const status = f.get("status") === "withdrawn" ? "withdrawn" : "declined";
  const err = await setOfferStatus(id(f.get("offer")), status);
  redirect(`/requests/${rid}?notice=${err ?? `offer_${status}`}`);
}

export async function offerListingAction(f: FormData) {
  await requireUser("/requests");
  const rid = id(f.get("request"));
  const note = String(f.get("note") ?? "").slice(0, 300);
  if (await refuseContact([note], true, "request")) redirect(`/requests/${rid}?notice=contact_details_blocked`);
  const r = await offerListing(rid, id(f.get("product")), note);
  updateTag("item-requests");
  redirect(`/requests/${rid}?notice=${r.ok ? "offered" : r.code}`);
}
