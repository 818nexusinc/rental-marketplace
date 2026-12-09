"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { todayInMoncton } from "@/modules/booking/dates";
import { submitCertificate } from "@/modules/protection/insurance";
import { parseCertificateForm } from "@/modules/protection/insurance-schema";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";
import { frMessage } from "@/lib/i18n";

export type CertificateFormState = { errors?: Record<string, string>; error?: string; done?: boolean };

export async function uploadCertificateAction(_prev: CertificateFormState, form: FormData): Promise<CertificateFormState> {
  const user = await requireUser("/sell/insurance");
  const organizationId = String(form.get("organizationId") ?? "");
  const tr = (m: string) => frMessage(m, user.locale);
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === organizationId);
  if (!store || !canManageListings(store.role)) return { error: tr("Only the store's owner or a manager can upload certificates.") };
  const parsed = parseCertificateForm(form, todayInMoncton());
  if (!parsed.ok) return { errors: Object.fromEntries(Object.entries(parsed.errors).map(([k, m]) => [k, tr(m)])) };
  const file = form.get("document");
  if (!(file instanceof File) || file.size === 0) return { errors: { document: tr("Choose the certificate file.") } };
  const r = await submitCertificate(user.id, store.id, parsed.value, new Uint8Array(await file.arrayBuffer()));
  if (!r.ok) return { error: tr(r.error) };
  revalidatePath("/sell/insurance");
  return { done: true };
}
