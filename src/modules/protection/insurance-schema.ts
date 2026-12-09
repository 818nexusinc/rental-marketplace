import { z } from "zod";
import { dollarsToCents } from "@/modules/listings/schema";

export const COVERAGE_TYPES = [
  ["commercial_liability", "Commercial general liability"],
  ["product_liability", "Product liability"],
  ["equipment", "Equipment / inland marine"],
  ["rental_business", "Rental business policy"],
  ["commercial_vehicle", "Commercial vehicle"],
  ["cargo", "Cargo"],
  ["other", "Other"],
] as const;
export type CoverageType = (typeof COVERAGE_TYPES)[number][0];
const COVERAGE_FR: Record<CoverageType, string> = {
  commercial_liability: "Responsabilité civile générale", product_liability: "Responsabilité du fait des produits",
  equipment: "Matériel / risques divers", rental_business: "Police d'entreprise de location", commercial_vehicle: "Véhicule commercial",
  cargo: "Marchandises transportées", other: "Autre",
};
export const coverageLabel = (t: string, fr = false) =>
  (fr ? COVERAGE_FR[t as CoverageType] : undefined) ?? COVERAGE_TYPES.find(([k]) => k === t)?.[1] ?? t;

/** Largest certificate file accepted (server actions take 3 MB bodies). */
export const MAX_CERTIFICATE_BYTES = 2_500_000;

export type CertificateFileType = "pdf" | "jpg" | "png" | "webp";
export const CERTIFICATE_MIME: Record<CertificateFileType, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", webp: "image/webp",
};

/** Identifies the file by its first bytes, so a renamed file can't pass. */
export function sniffCertificateType(b: Uint8Array): CertificateFileType | null {
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "pdf";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
      && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  return null;
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");

export const certificateSchema = z.object({
  coverageType: z.enum(COVERAGE_TYPES.map(([k]) => k) as [CoverageType, ...CoverageType[]], { message: "Pick the type of coverage." }),
  insuredName: z.string().trim().min(2, "Enter the name on the policy.").max(200),
  insurerName: z.string().trim().min(2, "Enter the insurance company.").max(200),
  policyNumber: z.string().trim().min(2, "Enter the policy number.").max(100),
  limitCents: z.number().int().positive().max(100_000_000_000).nullable(),
  effectiveOn: date,
  expiresOn: date,
}).refine((v) => v.expiresOn > v.effectiveOn, { path: ["expiresOn"], message: "The end date must be after the start date." });

export type CertificateInput = z.infer<typeof certificateSchema>;

/** Reads the certificate form. The limit is optional; a typed but invalid amount is an error. */
export function parseCertificateForm(form: FormData, today: string):
  { ok: true; value: CertificateInput } | { ok: false; errors: Record<string, string> } {
  const rawLimit = dollarsToCents(String(form.get("limit") ?? ""));
  const errors: Record<string, string> = {};
  if (rawLimit !== null && !Number.isFinite(rawLimit)) errors.limit = "Enter the limit in dollars, or leave it blank.";
  const r = certificateSchema.safeParse({
    coverageType: form.get("coverageType"),
    insuredName: String(form.get("insuredName") ?? ""),
    insurerName: String(form.get("insurerName") ?? ""),
    policyNumber: String(form.get("policyNumber") ?? ""),
    limitCents: rawLimit !== null && Number.isFinite(rawLimit) ? rawLimit : null,
    effectiveOn: String(form.get("effectiveOn") ?? ""),
    expiresOn: String(form.get("expiresOn") ?? ""),
  });
  if (!r.success) for (const i of r.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
  if (r.success && r.data.expiresOn <= today) errors.expiresOn ??= "This certificate has already ended. Upload your current one.";
  if (Object.keys(errors).length || !r.success) return { ok: false, errors };
  return { ok: true, value: r.data };
}
