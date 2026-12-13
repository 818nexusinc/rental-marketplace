import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { frMessage, translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { listStoreDocuments } from "@/modules/vendors/documents";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { uploadDocumentAction } from "./actions";

export const generateMetadata = localTitle("Licences and permits", "Licences et permis");
type SP = Promise<{ store?: string; notice?: string }>;

const KIND: Record<string, [string, string]> = {
  business_licence: ["Business licence", "Licence d'entreprise"], permit: ["Permit", "Permis"],
  registration: ["Business registration", "Immatriculation d'entreprise"], other: ["Other document", "Autre document"],
};
const STATUS: Record<string, [string, string]> = {
  pending: ["Waiting for our team", "En attente de notre équipe"], approved: ["Verified", "Vérifié"], rejected: ["Not accepted", "Non accepté"], expired: ["Expired", "Expiré"],
};
const NOTICES: Record<string, [string, string]> = {
  uploaded: ["Uploaded. Our team checks it, usually within two business days.", "Téléversé. Notre équipe le vérifie, habituellement en deux jours ouvrables."],
  invalid: ["Choose a type and give the document a name.", "Choisissez un type et nommez le document."],
  no_file: ["Choose the file to upload.", "Choisissez le fichier à téléverser."],
  not_allowed: ["Only the owner or a manager can upload documents.", "Seuls le propriétaire ou un gestionnaire peuvent téléverser des documents."],
  contact_blocked: ["Not saved: remove phone numbers, emails and links.", "Non enregistré : retirez les numéros, courriels et liens."],
};

async function Documents({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/documents");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/post");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  const docs = await listStoreDocuments(store.id);
  const msg = notice ? (NOTICES[notice]?.[fr ? 1 : 0] ?? frMessage(notice, user.locale)) : null;
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Licences and permits", "Licences et permis")}</h1>
        <p className="max-w-3xl text-zinc-700">{t("Upload your business licence, permits or registration. Once our team checks a document, your store page shows it as verified. Insurance certificates go under Insurance.", "Téléversez votre licence d'entreprise, vos permis ou votre immatriculation. Une fois vérifié par notre équipe, votre page de boutique l'affiche comme vérifié. Les certificats d'assurance vont sous Assurance.")}</p>
      </header>
      {msg ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{msg}</p> : null}
      {canManageListings(store.role) ? (
        <form action={uploadDocumentAction} className="grid gap-3 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
          <input type="hidden" name="organizationId" value={store.id} />
          <label className="flex flex-col gap-1 font-medium">{t("Type", "Type")}
            <select name="kind" className={inputClass}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{fr ? v[1] : v[0]}</option>)}</select></label>
          <label className="flex flex-col gap-1 font-medium">{t("Name", "Nom")}<input name="title" required maxLength={120} placeholder={t("e.g. City of Moncton business licence", "p. ex. Licence d'entreprise, Ville de Moncton")} className={inputClass} /></label>
          <label className="flex flex-col gap-1 font-medium">{t("Number (optional)", "Numéro (facultatif)")}<input name="number" maxLength={60} className={inputClass} /></label>
          <label className="flex flex-col gap-1 font-medium">{t("Issued by (optional)", "Délivré par (facultatif)")}<input name="issuedBy" maxLength={120} className={inputClass} /></label>
          <label className="flex flex-col gap-1 font-medium">{t("Expires (optional)", "Expire le (facultatif)")}<input type="date" name="expiresOn" className={inputClass} /></label>
          <label className="flex flex-col gap-1 font-medium">{t("File (PDF or photo, 2.5 MB max)", "Fichier (PDF ou photo, 2,5 Mo max)")}<input type="file" name="document" accept="application/pdf,image/*" required className={inputClass} /></label>
          <button type="submit" className={`${buttonClass} w-fit sm:col-span-2`}>{t("Upload", "Téléverser")}</button>
        </form>
      ) : null}
      <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
        {docs.length === 0 ? <li className="p-4 text-sm text-zinc-600">{t("Nothing uploaded yet.", "Rien de téléversé pour l'instant.")}</li> : docs.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
            <span><strong>{d.title}</strong> · {KIND[d.kind]?.[fr ? 1 : 0]}{d.expires_on ? ` · ${t("expires", "expire le")} ${d.expires_on}` : ""}</span>
            <span className={d.review_status === "approved" ? "font-semibold text-kelp" : d.review_status === "rejected" ? "text-red-700" : "text-zinc-600"}>
              {STATUS[d.review_status]?.[fr ? 1 : 0]}{d.review_note ? ` · ${d.review_note}` : ""}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="mx-auto w-full max-w-6xl px-6 py-10"><Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Documents searchParams={searchParams} /></Suspense></main>;
}
