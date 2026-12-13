"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { refuseContact } from "@/modules/messages/guard";
import { DOCUMENT_KINDS, submitStoreDocument, type DocumentKind } from "@/modules/vendors/documents";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";

export async function uploadDocumentAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/documents");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  const back = (n: string): never => { revalidatePath("/sell/documents"); redirect(`/sell/documents?store=${orgId}&notice=${encodeURIComponent(n)}`); };
  if (!store || !canManageListings(store.role)) back("not_allowed");
  const kind = String(form.get("kind")) as DocumentKind;
  const title = String(form.get("title") ?? "").trim().slice(0, 120);
  const number = String(form.get("number") ?? "").trim().slice(0, 60);
  const issuedBy = String(form.get("issuedBy") ?? "").trim().slice(0, 120);
  const expires = String(form.get("expiresOn") ?? "");
  if (!DOCUMENT_KINDS.includes(kind) || title.length < 2 || (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires))) back("invalid");
  if (await refuseContact([title, issuedBy], false, "store")) back("contact_blocked");
  const file = form.get("document");
  if (!(file instanceof File) || file.size === 0) back("no_file");
  const r = await submitStoreDocument(user.id, store!.id, { kind, title, number, issuedBy, expiresOn: expires || null }, new Uint8Array(await (file as File).arrayBuffer()));
  back(r.ok ? "uploaded" : r.error);
}
