import "server-only";
import { notifyCertificateReviewed } from "@/modules/notifications/events";
import { createHash, randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CERTIFICATE_MIME, MAX_CERTIFICATE_BYTES, sniffCertificateType, type CertificateInput } from "./insurance-schema";

const BUCKET = "insurance-certificates";

export interface CertificateRow {
  id: string; organization_id: string; coverage_type: string; insured_legal_name: string; insurer_name: string;
  policy_number: string; limit_cents: number | null; effective_on: string; expires_on: string;
  review_status: "pending" | "verified" | "rejected" | "expired"; review_note: string | null;
  reviewed_at: string | null; created_at: string; document_sha256: string | null;
}
export interface StaffCertificate extends CertificateRow { store_name: string; store_handle: string | null; document_url: string }

const COLUMNS = "id, organization_id, coverage_type, insured_legal_name, insurer_name, policy_number, limit_cents, effective_on, expires_on, review_status, review_note, reviewed_at, created_at, document_sha256";

const SUBMIT_ERRORS: Record<string, string> = {
  not_authorized: "Only the store's owner or a manager can upload certificates.",
  already_expired: "This certificate has already ended. Upload your current one.",
  invalid_dates: "The end date must be after the start date.",
  too_many_pending: "You already have 3 certificates waiting for review. We'll check those first.",
  missing_details: "Fill in the name, insurer and policy number.",
};

/**
 * Stores a certificate in the private bucket and records it for staff review. The caller has
 * checked the person belongs to the store; the database checks it again (owner or manager).
 */
export async function submitCertificate(userId: string, organizationId: string, input: CertificateInput, bytes: Uint8Array):
  Promise<{ ok: true } | { ok: false; error: string }> {
  if (bytes.length === 0) return { ok: false, error: "Choose the certificate file." };
  if (bytes.length > MAX_CERTIFICATE_BYTES) return { ok: false, error: "That file is over 2.5 MB. Try a smaller scan or a PDF." };
  const type = sniffCertificateType(bytes);
  if (!type) return { ok: false, error: "Upload a PDF, JPEG, PNG or WebP file." };

  const db = createSupabaseAdminClient();
  const path = `${organizationId}/${randomUUID()}.${type}`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { error: upErr } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: CERTIFICATE_MIME[type], upsert: false });
  if (upErr) {
    console.error("certificate upload failed", upErr.message);
    return { ok: false, error: "The file didn't upload. Please try again." };
  }
  const { error } = await db.rpc("submit_insurance_certificate", {
    p_org: organizationId, p_actor: userId, p_coverage_type: input.coverageType, p_insured_legal_name: input.insuredName,
    p_insurer_name: input.insurerName, p_policy_number: input.policyNumber, p_limit_cents: input.limitCents,
    p_effective_on: input.effectiveOn, p_expires_on: input.expiresOn, p_document_path: path, p_sha256: sha256,
  });
  if (error) {
    await db.storage.from(BUCKET).remove([path]);
    const key = Object.keys(SUBMIT_ERRORS).find((k) => error.message.includes(k));
    if (!key) console.error("certificate submit failed", error.message);
    return { ok: false, error: key ? SUBMIT_ERRORS[key] : "The certificate didn't save. Please try again." };
  }
  return { ok: true };
}

/** A store's certificates, newest first. Callers check the person belongs to the store. */
export async function listStoreCertificates(organizationId: string): Promise<CertificateRow[]> {
  const db = createSupabaseAdminClient();
  await db.rpc("expire_insurance_certificates");
  const { data, error } = await db.from("vendor_insurance_certificates").select(COLUMNS)
    .eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as CertificateRow[];
}

/** Certificates for the staff queue: pending (oldest first) and currently verified. Staff-only callers. */
export async function listCertificatesForStaff(): Promise<{ pending: StaffCertificate[]; verified: StaffCertificate[] }> {
  const db = createSupabaseAdminClient();
  await db.rpc("expire_insurance_certificates");
  const { data, error } = await db.from("vendor_insurance_certificates")
    .select(`${COLUMNS}, document_path, organizations(display_name, handle)`)
    .in("review_status", ["pending", "verified"]).order("created_at", { ascending: true }).limit(200);
  if (error) throw new Error(error.message);
  type R = CertificateRow & { document_path: string; organizations: { display_name: string; handle: string | null } | null };
  const rows = (data ?? []) as unknown as R[];
  const signed = new Map<string, string>();
  if (rows.length) {
    const { data: urls } = await db.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.document_path), 3600);
    for (const u of urls ?? []) if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl);
  }
  const all = rows.map(({ document_path, organizations, ...r }) => ({
    ...r, store_name: organizations?.display_name ?? "", store_handle: organizations?.handle ?? null, document_url: signed.get(document_path) ?? "",
  }));
  return { pending: all.filter((c) => c.review_status === "pending"), verified: all.filter((c) => c.review_status === "verified") };
}

export type ReviewDecision = "verify" | "reject" | "revoke";

/** Records a staff decision; the database checks the staff role and updates the store's badge. */
export async function reviewCertificate(staffId: string, certificateId: string, decision: ReviewDecision, note: string):
  Promise<"cert_verified" | "cert_rejected" | "cert_revoked" | "note_required" | "not_pending" | "cert_expired" | "not_allowed" | "cert_failed"> {
  const db = createSupabaseAdminClient();
  const { error } = await db.rpc("review_insurance_certificate", { p_id: certificateId, p_staff: staffId, p_decision: decision, p_note: note.trim() || null });
  if (!error) await notifyCertificateReviewed(certificateId, decision, note.trim() || null);
  if (!error) return decision === "verify" ? "cert_verified" : decision === "reject" ? "cert_rejected" : "cert_revoked";
  if (error.message.includes("note_required")) return "note_required";
  if (error.message.includes("not_pending") || error.message.includes("not_verified")) return "not_pending";
  if (error.message.includes("already_expired")) return "cert_expired";
  if (error.message.includes("not_authorized")) return "not_allowed";
  console.error("certificate review failed", error.message);
  return "cert_failed";
}

/** Marks lapsed certificates expired and drops the store badge when none remain (scheduled job). */
export async function expireCertificates(): Promise<number> {
  const { data, error } = await createSupabaseAdminClient().rpc("expire_insurance_certificates");
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}
