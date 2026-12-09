import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { modeFromEnv } from "@/modules/integrations/registry";
import { canManagePayouts, getActiveStore, type MyOrganization } from "@/modules/vendors/service";
import { startPayoutSetup } from "./actions";
import { canReadPayoutStatement } from "@/modules/vendors/payout-statement";
import { translator } from "@/lib/i18n";
import { LoadingText } from "@/components/loading-text";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Payouts", "Versements");

type SP = Promise<{ store?: string; returned?: string; error?: string }>;

const ERRORS: Record<string, [string, string]> = {
  owner: ["Only the store's owner can set up payouts.", "Seul le propriétaire de la boutique peut configurer les versements."],
  off: ["Payouts aren't switched on yet. They open together with checkout.", "Les versements ne sont pas encore activés. Ils ouvriront en même temps que le paiement."],
  failed: ["We couldn't reach Stripe just now. Please try again in a minute.", "Impossible de joindre Stripe pour le moment. Réessayez dans une minute."],
};

function statusText(store: MyOrganization, fr: boolean): { title: string; body: string; action: string | null } {
  const t = translator(fr);
  const update = t("Update details", "Mettre à jour les renseignements");
  const finish = t("Finish setup", "Terminer la configuration");
  if (store.payouts_enabled) {
    return store.payout_details_due
      ? { title: t("Payouts are on, but Stripe needs more details", "Les versements sont activés, mais Stripe a besoin de plus de renseignements"),
          body: t("Add them soon so your payouts keep flowing.", "Ajoutez-les bientôt pour que vos versements continuent."), action: update }
      : { title: t("Payouts are set up", "Les versements sont configurés"),
          body: t("Money from your orders is sent to your bank account after each rental ends or each sale is delivered.", "L'argent de vos commandes est versé dans votre compte bancaire après chaque location terminée ou chaque vente remise."), action: update };
  }
  switch (store.payout_status) {
    case "not_started":
      return { title: t("Set up payouts", "Configurer les versements"),
        body: t("Stripe, our payment partner, asks for your name, address, date of birth and bank account. It takes about 5 minutes. You need this before your first paid order.",
          "Stripe, notre partenaire de paiement, demande votre nom, votre adresse, votre date de naissance et votre compte bancaire. Cela prend environ 5 minutes. C'est nécessaire avant votre première commande payée."),
        action: t("Set up payouts", "Configurer les versements") };
    case "rejected":
      return { title: t("Stripe couldn't approve payouts for this store", "Stripe n'a pas pu approuver les versements pour cette boutique"),
        body: t("Contact us and we'll help you sort it out.", "Communiquez avec nous et nous vous aiderons à régler la situation."), action: null };
    case "restricted":
      return { title: t("Stripe needs more information", "Stripe a besoin de plus de renseignements"),
        body: t("Payouts are paused until you finish the missing details.", "Les versements sont suspendus jusqu'à ce que vous fournissiez les renseignements manquants."), action: finish };
    default:
      return store.payout_details_due
        ? { title: t("Finish setting up payouts", "Terminez la configuration des versements"), body: t("A few details are still missing.", "Il manque encore quelques renseignements."), action: finish }
        : { title: t("Stripe is checking your details", "Stripe vérifie vos renseignements"),
            body: t("This usually takes a few minutes. This page updates once Stripe is done.", "Cela prend habituellement quelques minutes. Cette page se met à jour une fois que Stripe a terminé."),
            action: t("Review details", "Revoir les renseignements") };
  }
}

async function Payouts({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/payouts");
  const { store: storeId, returned, error } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const mode = modeFromEnv(process.env.STRIPE_CONNECT_MODE);
  const isOwner = canManagePayouts(store.role);
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const text = statusText(store, fr);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Payouts", "Versements")}</h1>
      </header>

      {mode === "sandbox" ? (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t("Test mode: no real money moves. On Stripe's form, use test details such as phone code 000 000, bank transit 11000, institution 000 and account 000123456789.",
            "Mode test : aucun argent réel ne circule. Dans le formulaire de Stripe, utilisez des données de test comme le code 000 000, le numéro de domiciliation 11000, l'institution 000 et le compte 000123456789.")}
        </p>
      ) : null}
      {error && ERRORS[error] ? <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-red-900">{ERRORS[error][fr ? 1 : 0]}</p> : null}
      {returned && !store.payouts_enabled && store.payout_status === "pending" && !store.payout_details_due ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">{t("Thanks. Stripe has your details.", "Merci. Stripe a reçu vos renseignements.")}</p>
      ) : null}

      {mode === "disabled" ? (
        <section className="rounded-xl border border-zinc-200 p-5">
          <h2 className="font-semibold text-zinc-900">{t("Payouts open with checkout", "Les versements ouvrent avec le paiement")}</h2>
          <p className="mt-1 text-zinc-700">{t("You can list and share items now. We'll let you know when you can set up payouts.", "Vous pouvez déjà publier et partager des articles. Nous vous dirons quand configurer vos versements.")}</p>
        </section>
      ) : (
        <section className="flex flex-col items-start gap-3 rounded-xl border border-zinc-200 p-5">
          <h2 className="text-xl font-semibold text-zinc-900">{text.title}</h2>
          <p className="text-zinc-700">{text.body}</p>
          {text.action && isOwner ? (
            <form action={startPayoutSetup}>
              <input type="hidden" name="organizationId" value={store.id} />
              <button type="submit" className={buttonClass}>{text.action}</button>
            </form>
          ) : null}
          {text.action && !isOwner ? <p className="text-sm text-zinc-600">{t("Only the store's owner can change payout details.", "Seul le propriétaire de la boutique peut modifier les renseignements de versement.")}</p> : null}
          {canReadPayoutStatement(store.role) ? (
            <Link href={`/sell/payouts/statement?store=${store.id}`} className="text-sm underline">{t("See your payout statement", "Voir votre relevé des versements")}</Link>
          ) : null}
          <p className="text-xs text-zinc-500">{t("Payments are processed by Stripe. Your bank details go straight to Stripe and are never stored by us.", "Les paiements sont traités par Stripe. Vos coordonnées bancaires vont directement à Stripe et ne sont jamais conservées par nous.")}</p>
        </section>
      )}
    </div>
  );
}

export default function PayoutsPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading payouts…" fr="Chargement des versements…" />}>
        <Payouts searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
