"use client";

import { useActionState } from "react";
import { buttonClass, Field, FormMessage, inputClass } from "@/components/form";
import { COVERAGE_TYPES } from "@/modules/protection/insurance-schema";
import { uploadCertificateAction, type CertificateFormState } from "./actions";

export function CertificateForm({ organizationId, defaultName }: { organizationId: string; defaultName: string }) {
  const [state, action, pending] = useActionState<CertificateFormState, FormData>(uploadCertificateAction, {});
  const e = state.errors ?? {};
  const err = (k: string) => (e[k] ? [e[k]] : undefined);
  return (
    <form action={action} className="flex flex-col gap-4" key={state.done ? "done" : "form"}>
      <input type="hidden" name="organizationId" value={organizationId} />
      <FormMessage error={state.error} message={state.done ? "Thanks. We'll check your certificate, usually within 2 business days." : undefined} />
      <div className="flex flex-col gap-1">
        <label htmlFor="coverageType" className="text-sm font-medium text-zinc-900">Type of coverage</label>
        <select id="coverageType" name="coverageType" className={inputClass} defaultValue="commercial_liability" aria-invalid={e.coverageType ? true : undefined}>
          {COVERAGE_TYPES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        {e.coverageType ? <p className="text-xs text-red-700">{e.coverageType}</p> : null}
      </div>
      <Field label="Name of the insured (as on the certificate)" name="insuredName" defaultValue={defaultName} required error={err("insuredName")} />
      <Field label="Insurance company" name="insurerName" required error={err("insurerName")} />
      <Field label="Policy number" name="policyNumber" required error={err("policyNumber")} />
      <Field label="Coverage limit (optional, CAD)" name="limit" inputMode="decimal" placeholder="2,000,000" error={err("limit") ?? err("limitCents")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Coverage starts" name="effectiveOn" type="date" required error={err("effectiveOn")} />
        <Field label="Coverage ends" name="expiresOn" type="date" required error={err("expiresOn")} />
      </div>
      <Field label="Certificate file" name="document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required
        hint="PDF or photo, up to 2.5 MB. Only our staff can open it." error={err("document")} />
      <div><button type="submit" className={buttonClass} disabled={pending}>{pending ? "Uploading…" : "Send for review"}</button></div>
    </form>
  );
}
