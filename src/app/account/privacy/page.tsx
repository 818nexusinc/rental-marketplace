import Link from "next/link";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { myPrivacyRequests } from "@/modules/privacy/export";
import { requestClosureAction, withdrawClosureAction } from "./actions";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Your data and privacy", "Vos données et votre vie privée");

type SP = Promise<{ error?: string; notice?: string }>;

const MESSAGES: Record<string, { en: string; fr: string; error?: boolean }> = {
  too_many_exports: { en: "You can download your data 5 times a day. Try again tomorrow.", fr: "Vous pouvez télécharger vos données 5 fois par jour. Réessayez demain.", error: true },
  already_requested: { en: "You already asked to close your account. We'll be in touch.", fr: "Vous avez déjà demandé la fermeture de votre compte. Nous vous écrirons.", error: true },
  confirm: { en: "Tick the box to confirm.", fr: "Cochez la case pour confirmer.", error: true },
  failed: { en: "Something went wrong. Please try again.", fr: "Une erreur s'est produite. Réessayez.", error: true },
  closure_requested: { en: "Request sent. Our team will reply within 30 days.", fr: "Demande envoyée. Notre équipe répondra d'ici 30 jours." },
  closure_withdrawn: { en: "Request withdrawn. Your account stays open.", fr: "Demande retirée. Votre compte reste ouvert." },
};

async function Privacy({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/account/privacy");
  const fr = user.locale === "fr-CA";
  const t = (en: string, frText: string) => (fr ? frText : en);
  const { error, notice } = await searchParams;
  const m = MESSAGES[error ?? notice ?? ""];
  const requests = await myPrivacyRequests();
  const openClosure = requests.find((r) => r.kind === "closure" && r.status === "open");
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href="/account" className="underline">{t("Your account", "Votre compte")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Your data and privacy", "Vos données et votre vie privée")}</h1>
      </header>
      {m ? <p role={m.error ? "alert" : "status"} className={`rounded-lg px-4 py-3 ${m.error ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900"}`}>{fr ? m.fr : m.en}</p> : null}

      <section aria-labelledby="what" className="flex flex-col gap-2">
        <h2 id="what" className="text-lg font-semibold text-zinc-900">{t("What we keep", "Ce que nous conservons")}</h2>
        <ul className="list-disc pl-5 text-sm text-zinc-700">
          <li>{t("Your name, email, phone and language.", "Votre nom, courriel, téléphone et langue.")}</li>
          <li>{t("Your home address, if you gave it (private: stores never see it).", "Votre adresse domiciliaire, si vous l'avez donnée (privée : les boutiques ne la voient jamais).")}</li>
          <li>{t("Results of checks (for example \"ID verified\", your province, over 18). Stripe keeps ID images, not us.", "Les résultats des vérifications (par exemple « identité vérifiée », votre province, 18 ans et plus). Stripe conserve les images des pièces, pas nous.")}</li>
          <li>{t("Your orders, messages, reviews and the emails we sent you. Card details stay with Stripe.", "Vos commandes, messages, avis et les courriels envoyés. Les données de carte restent chez Stripe.")}</li>
        </ul>
      </section>

      <section aria-labelledby="download" className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-5">
        <h2 id="download" className="font-semibold text-zinc-900">{t("Download your data", "Télécharger vos données")}</h2>
        <p className="text-sm text-zinc-700">{t("A file (JSON) with everything tied to your account.", "Un fichier (JSON) avec tout ce qui est lié à votre compte.")}</p>
        <a href="/account/privacy/export" className={`${buttonClass} w-fit`} download>{t("Download my data", "Télécharger mes données")}</a>
      </section>

      <section aria-labelledby="close" className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-5">
        <h2 id="close" className="font-semibold text-zinc-900">{t("Close your account", "Fermer votre compte")}</h2>
        {openClosure ? (
          <>
            <p className="text-sm text-zinc-700">{t("You asked to close your account. Our team will reply within 30 days.", "Vous avez demandé la fermeture de votre compte. Notre équipe répondra d'ici 30 jours.")}</p>
            <form action={withdrawClosureAction}><button type="submit" className="text-sm text-emerald-800 underline">{t("Withdraw my request", "Retirer ma demande")}</button></form>
          </>
        ) : (
          <form action={requestClosureAction} className="flex flex-col gap-3 text-sm">
            <p className="text-zinc-700">{t(
              "We finish any open orders, deposits and payouts first. Then we close the account and remove your details, except records the law makes us keep (orders, payments and tax), which we keep only as long as required.",
              "Nous terminons d'abord les commandes, dépôts et versements en cours. Ensuite, nous fermons le compte et supprimons vos renseignements, sauf ce que la loi nous oblige à garder (commandes, paiements, taxes), conservé seulement le temps requis.")}</p>
            <label className="flex flex-col gap-1 font-medium text-zinc-900">{t("Anything we should know? (optional)", "Quelque chose à nous dire? (facultatif)")}
              <textarea name="reason" rows={2} maxLength={1000} className={inputClass} />
            </label>
            <label className="flex items-center gap-2"><input type="checkbox" name="confirm" value="yes" required /> {t("I want to close my account", "Je veux fermer mon compte")}</label>
            <button type="submit" className="w-fit rounded-lg bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800">{t("Ask to close my account", "Demander la fermeture")}</button>
          </form>
        )}
      </section>
    </div>
  );
}

export default function PrivacyPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Privacy searchParams={props.searchParams} /></Suspense>
    </main>
  );
}
