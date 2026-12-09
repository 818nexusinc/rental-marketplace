"use client";

import { useActionState } from "react";
import { buttonClass, Field, FormMessage, inputClass } from "@/components/form";
import { COVERAGE_TYPES, coverageLabel } from "@/modules/protection/insurance-schema";
import { uploadCertificateAction, type CertificateFormState } from "./actions";

export function CertificateForm({ organizationId, defaultName, fr = false }: { organizationId: string; defaultName: string; fr?: boolean }) {
  const t = (en: string, frText: string) => (fr ? frText : en);
  const [state, action, pending] = useActionState<CertificateFormState, FormData>(uploadCertificateAction, {});
  const e = state.errors ?? {};
  const err = (k: string) => (e[k] ? [e[k]] : undefined);
  return (
    <form action={action} className="flex flex-col gap-4" key={state.done ? "done" : "form"}>
      <input type="hidden" name="organizationId" value={organizationId} />
      <FormMessage error={state.error} message={state.done ? t("Thanks. We'll check your certificate, usually within 2 business days.", "Merci. Nous vérifierons votre certificat, habituellement dans un délai de 2 jours ouvrables.") : undefined} />
      <div className="flex flex-col gap-1">
        <label htmlFor="coverageType" className="text-sm font-medium text-zinc-900">{t("Type of coverage", "Type de couverture")}</label>
        <select id="coverageType" name="coverageType" className={inputClass} defaultValue="commercial_liability" aria-invalid={e.coverageType ? true : undefined}>
          {COVERAGE_TYPES.map(([k]) => <option key={k} value={k}>{coverageLabel(k, fr)}</option>)}
        </select>
        {e.coverageType ? <p className="text-xs text-red-700">{e.coverageType}</p> : null}
      </div>
      <Field label={t("Name of the insured (as on the certificate)", "Nom de l'assuré (comme sur le certificat)")} name="insuredName" defaultValue={defaultName} required error={err("insuredName")} />
      <Field label={t("Insurance company", "Compagnie d'assurance")} name="insurerName" required error={err("insurerName")} />
      <Field label={t("Policy number", "Numéro de police")} name="policyNumber" required error={err("policyNumber")} />
      <Field label={t("Coverage limit (optional, CAD)", "Limite de couverture (facultatif, $ CA)")} name="limit" inputMode="decimal" placeholder={fr ? "2 000 000" : "2,000,000"} error={err("limit") ?? err("limitCents")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Coverage starts", "Début de la couverture")} name="effectiveOn" type="date" required error={err("effectiveOn")} />
        <Field label={t("Coverage ends", "Fin de la couverture")} name="expiresOn" type="date" required error={err("expiresOn")} />
      </div>
      <Field label={t("Certificate file", "Fichier du certificat")} name="document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required
        hint={t("PDF or photo, up to 2.5 MB. Only our staff can open it.", "PDF ou photo, jusqu'à 2,5 Mo. Seul notre personnel peut l'ouvrir.")} error={err("document")} />
      <div><button type="submit" className={buttonClass} disabled={pending}>{pending ? t("Uploading…", "Téléversement…") : t("Send for review", "Envoyer pour examen")}</button></div>
    </form>
  );
}
