import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { CERTIFICATE_MIME, MAX_CERTIFICATE_BYTES, sniffCertificateType } from "@/modules/protection/insurance-schema";

const BUCKET = "store-documents";
export const DOCUMENT_KINDS = ["business_licence", "permit", "registration", "other"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export interface StoreDocument {
  id: string; organization_id: string; kind: DocumentKind; title: string; number: string | null; issued_by: string | null;
  expires_on: string | null; review_status: string; review_note: string | null; created_at: string;
}
const COLUMNS = "id, organization_id, kind, title, number, issued_by, expires_on, review_status, review_note, created_at";

export async function submitStoreDocument(userId: string, organizationId: string,
  v: { kind: DocumentKind; title: string; number: string; issuedBy: string; expiresOn: string | null }, bytes: Uint8Array): Promise<{ ok: true } | { ok: false; error: string }> {
  if (bytes.byteLength > MAX_CERTIFICATE_BYTES) return { ok: false, error: "The file is too large (2.5 MB max)." };
  const type = sniffCertificateType(bytes);
  if (!type) return { ok: false, error: "Upload a PDF or a photo (JPEG, PNG or WebP)." };
  const db = createSupabaseAdminClient();
  const path = `${organizationId}/${crypto.randomUUID()}.${type}`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { error: upErr } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: CERTIFICATE_MIME[type], upsert: false });
  if (upErr) return { ok: false, error: "The upload didn't work. Please try again." };
  const { error } = await db.from("store_documents").insert({
    organization_id: organizationId, kind: v.kind, title: v.title, number: v.number || null, issued_by: v.issuedBy || null,
    expires_on: v.expiresOn, document_path: path, document_sha256: sha256, submitted_by: userId,
  });
  if (error) { await db.storage.from(BUCKET).remove([path]); return { ok: false, error: "The upload didn't work. Please try again." }; }
  return { ok: true };
}

export async function listStoreDocuments(organizationId: string): Promise<StoreDocument[]> {
  const { data } = await (await createSupabaseServerClient()).from("store_documents").select(COLUMNS).eq("organization_id", organizationId).order("created_at", { ascending: false });
  return (data ?? []) as StoreDocument[];
}

export async function pendingDocumentsForStaff(): Promise<(StoreDocument & { store: string; url: string | null })[]> {
  const db = createSupabaseAdminClient();
  const { data } = await db.from("store_documents").select(`${COLUMNS}, document_path, organizations(display_name)`).eq("review_status", "pending").order("created_at").limit(50);
  const rows = (data ?? []) as unknown as (StoreDocument & { document_path: string; organizations: { display_name: string } })[];
  if (!rows.length) return [];
  const { data: urls } = await db.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.document_path), 3600);
  return rows.map((r, i) => ({ ...r, store: r.organizations.display_name, url: urls?.[i]?.signedUrl ?? null }));
}

export async function reviewStoreDocument(staffId: string, id: string, decision: "approved" | "rejected", note: string): Promise<string | null> {
  const { error } = await createSupabaseAdminClient().rpc("review_store_document", { p_id: id, p_staff: staffId, p_decision: decision, p_note: note.slice(0, 500) });
  return error ? (error.message.includes("already_reviewed") ? "already_reviewed" : error.code === "42501" ? "not_allowed" : "failed") : null;
}

export async function verifiedDocumentKinds(handle: string): Promise<DocumentKind[]> {
  "use cache";
  cacheTag(`storefront:${handle}`);
  cacheLife("hours");
  const { data } = await createSupabasePublicClient().rpc("store_verified_documents", { p_handle: handle });
  return (data ?? []) as DocumentKind[];
}
