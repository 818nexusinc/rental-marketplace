import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/form";
import { requireUser, safeNext } from "@/lib/auth";
import { modeFromEnv } from "@/modules/integrations/registry";
import { verifiedKindsForCheckout } from "@/modules/trust/identity";
import { startIdCheckAction } from "./actions";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Verify to rent", "Vérification pour louer");

type SP = Promise<{ next?: string; result?: string; error?: string; need?: string; saved?: string }>;

const RESULT: Record<string, { en: string; fr: string; ok: boolean }> = {
  verified: { en: "Your ID is verified.", fr: "Votre pièce d'identité est vérifiée.", ok: true },
  already_recorded: { en: "Your ID is verified.", fr: "Votre pièce d'identité est vérifiée.", ok: true },
  processing: { en: "Stripe is still checking your ID. This usually takes a minute; refresh shortly.", fr: "Stripe vérifie encore votre pièce. Actualisez dans un instant.", ok: true },
  requires_input: { en: "The check didn't go through. Try again with a clear photo of a valid ID.", fr: "La vérification n'a pas abouti. Réessayez avec une photo nette d'une pièce valide.", ok: false },
  requires_review: { en: "Our team needs to review your check. We'll email you.", fr: "Notre équipe doit examiner votre vérification. Nous vous écrirons.", ok: false },
  canceled: { en: "The check was cancelled.", fr: "La vérification a été annulée.", ok: false },
};

function Step({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <li className="flex items-start gap-3"><span aria-hidden="true" className={ok ? "text-emerald-700" : "text-zinc-400"}>{ok ? "✓" : "○"}</span><div>{children}</div></li>;
}

async function Verify({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/account/verify");
  const { next: rawNext, result, error, need, saved } = await searchParams;
  const needId = need === "id";
  const next = safeNext(rawNext, "/account");
  const fr = user.locale === "fr-CA";
  const sandbox = modeFromEnv(process.env.STRIPE_IDENTITY_MODE) === "sandbox";
  const idOn = modeFromEnv(process.env.STRIPE_IDENTITY_MODE) !== "disabled";
  const kinds = new Set(await verifiedKindsForCheckout(user.id, sandbox));
  const done = { email: user.emailConfirmed, phone: kinds.has("phone"), address: kinds.has("address"), id: kinds.has("identity_document") };
  const ready = done.email && done.phone && done.address && (!needId || done.id);
  const nextQs = rawNext ? `?next=${encodeURIComponent(next)}` : "";
  const r = result ? RESULT[result] : undefined;
  const t = (en: string, frText: string) => (fr ? frText : en);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Verify to rent", "Vérification pour louer")}</h1>
      <p className="text-zinc-700">{t(
        "Vendors lend you their things, so every renter verifies their phone and gives their home address once. Items with a deposit over $500, and a few categories, also need a photo ID check.",
        "Les vendeurs vous prêtent leurs biens : chaque locataire vérifie une fois son téléphone et indique son adresse domiciliaire. Les articles avec un dépôt de plus de 500 $, et quelques catégories, demandent aussi une pièce d'identité avec photo.")}</p>
      {needId && !done.id ? <p role="status" className="rounded-lg bg-sky-50 px-4 py-3 text-sky-900">{t("This item needs a photo ID check.", "Cet article demande une vérification de pièce d'identité.")}</p> : null}
      {saved === "address" ? <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">{t("Address saved.", "Adresse enregistrée.")}</p> : null}
      {r ? <p role={r.ok ? "status" : "alert"} className={`rounded-lg px-4 py-3 ${r.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900"}`}>{fr ? r.fr : r.en}</p> : null}
      {error ? <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-red-900">{t("We couldn't start the ID check. Please try again.", "Impossible de lancer la vérification. Réessayez.")}</p> : null}
      {sandbox ? <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{t("Test mode: on Stripe's page, choose a test outcome instead of using a real ID.", "Mode test : sur la page Stripe, choisissez un résultat de test au lieu d'une vraie pièce.")}</p> : null}
      <ol className="flex flex-col gap-4">
        <Step ok={done.email}>{t("Email confirmed", "Courriel confirmé")}{!done.email ? <p className="text-sm text-zinc-600">{t("Use the link we emailed you.", "Utilisez le lien envoyé par courriel.")}</p> : null}</Step>
        <Step ok={done.phone}>{t("Phone verified", "Téléphone vérifié")}{!done.phone ? <p><Link href="/account/phone" className="text-sm text-emerald-800 underline">{t("Verify your phone", "Vérifier votre téléphone")}</Link></p> : null}</Step>
        <Step ok={done.address}>{t("Home address (kept private)", "Adresse domiciliaire (reste privée)")}
          <p><Link href={`/account/address${nextQs}`} className="text-sm text-emerald-800 underline">{done.address ? t("Change your address", "Modifier votre adresse") : t("Add your address", "Ajouter votre adresse")}</Link></p>
        </Step>
        <Step ok={done.id}>
          {needId ? t("Photo ID and selfie", "Pièce d'identité et égoportrait") : t("Photo ID and selfie (only for items with a deposit over $500 or in some categories)", "Pièce d'identité et égoportrait (seulement pour les dépôts de plus de 500 $ ou certaines catégories)")}
          {!done.id && idOn ? (
            <form action={startIdCheckAction} className="mt-2">
              <input type="hidden" name="next" value={next} />
              <button type="submit" className={buttonClass}>{t("Verify my ID with Stripe", "Vérifier ma pièce avec Stripe")}</button>
              <p className="mt-1 text-xs text-zinc-500">{t("Stripe checks your ID and keeps the images. We only keep the result, your province and that you're over 18.",
                "Stripe vérifie votre pièce et conserve les images. Nous gardons seulement le résultat, votre province et le fait que vous avez 18 ans ou plus.")}</p>
            </form>
          ) : null}
          {!done.id && !idOn ? <p className="text-sm text-zinc-600">{t("ID checks open soon.", "Les vérifications d'identité arrivent bientôt.")}</p> : null}
        </Step>
      </ol>
      {ready ? <Link href={next} className={`${buttonClass} w-fit`}>{t("Continue", "Continuer")}</Link> : null}
    </div>
  );
}

export default function VerifyPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Verify searchParams={props.searchParams} /></Suspense>
    </main>
  );
}
