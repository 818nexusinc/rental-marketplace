import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { storeAutomations, TRIGGERS, type Automation } from "@/modules/vendors/automations";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { deleteAutomationAction, saveAutomationAction } from "./actions";

export const generateMetadata = localTitle("Automatic messages", "Messages automatiques");

type SP = Promise<{ store?: string; notice?: string }>;

const TRIGGER_TEXT: Record<string, [string, string]> = {
  order_confirmed: ["When an order is paid (or a giveaway claimed)", "Quand une commande est payée (ou un don réclamé)"],
  booking_request_received: ["When someone requests to book", "Quand quelqu'un demande à réserver"],
  sale_return_requested: ["When a buyer asks to return something", "Quand un acheteur demande un retour"],
};
const NOTICES: Record<string, [string, string]> = {
  saved: ["Saved. It will run on new orders from now on.", "Enregistré. Il s'appliquera aux nouvelles commandes."],
  deleted: ["Deleted.", "Supprimé."],
  invalid_message: ["Write a message of up to 1,000 characters.", "Écrivez un message d'au plus 1 000 caractères."],
  too_many: ["A store can have up to 20 automatic messages.", "Une boutique peut avoir jusqu'à 20 messages automatiques."],
  not_allowed: ["Only the owner or a manager can change automatic messages.", "Seuls le propriétaire ou un gestionnaire peuvent les modifier."],
  contact_blocked: ["Not saved: remove phone numbers, emails, links, other apps and payment outside the app. All contact stays in the app.", "Non enregistré : retirez les numéros, courriels, liens, autres applications et paiements hors de l'application. Tous les échanges restent dans l'application."],
  failed: ["That didn't work. Please try again.", "Cela n'a pas fonctionné. Veuillez réessayer."],
};

function RuleForm({ storeId, rule, fr }: { storeId: string; rule?: Automation; fr: boolean }) {
  const t = translator(fr);
  return (
    <form action={saveAutomationAction} className="flex flex-col gap-3 text-sm">
      <input type="hidden" name="organizationId" value={storeId} />
      {rule ? <input type="hidden" name="id" value={rule.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 font-medium">{t("When", "Quand")}
          <select name="trigger" defaultValue={rule?.trigger_event ?? "order_confirmed"} className={inputClass}>
            {TRIGGERS.map((k) => <option key={k} value={k}>{fr ? TRIGGER_TEXT[k][1] : TRIGGER_TEXT[k][0]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-medium">{t("For", "Pour")}
          <select name="onlyKind" defaultValue={rule?.only_kind ?? ""} className={inputClass}>
            <option value="">{t("Rentals and purchases", "Locations et achats")}</option>
            <option value="rental">{t("Rentals only", "Locations seulement")}</option>
            <option value="sale">{t("Purchases and giveaways only", "Achats et dons seulement")}</option>
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 font-medium">{t("Send this message to the customer", "Envoyer ce message au client")}
        <textarea name="message" required maxLength={1000} rows={3} defaultValue={rule?.message ?? ""} className={inputClass}
          placeholder={t("e.g. Thanks! Pick-up is at the side door; text me when you're outside.", "p. ex. Merci! La cueillette se fait par la porte de côté.")} />
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={rule?.enabled ?? true} /> {t("On", "Activé")}</label>
      <button type="submit" className={`${buttonClass} self-start`}>{rule ? t("Save changes", "Enregistrer") : t("Add automatic message", "Ajouter")}</button>
    </form>
  );
}

async function Automations({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/automations");
  const { store: storeId, notice } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const fr = user.locale === "fr-CA";
  const t = translator(fr);
  const can = canManageListings(store.role);
  const rules = await storeAutomations(store.id);
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Automatic messages", "Messages automatiques")}</h1>
        <p className="text-zinc-700">{t("Send the same message every time something happens, like pick-up instructions when an order is paid. It goes into the order's conversation from your store, once per order, marked as automatic.",
          "Envoyez le même message chaque fois qu'un événement se produit, comme les consignes de cueillette quand une commande est payée. Il va dans la conversation de la commande, une fois par commande, marqué comme automatique.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{fr ? NOTICES[notice][1] : NOTICES[notice][0]}</p> : null}
      {rules.length ? (
        <ul className="flex flex-col gap-4">
          {rules.map((r) => (
            <li key={r.id} className="flex flex-col gap-3 rounded-xl border border-line p-4">
              <p className="text-sm text-zinc-600">{fr ? TRIGGER_TEXT[r.trigger_event][1] : TRIGGER_TEXT[r.trigger_event][0]} · {r.enabled ? t("on", "activé") : t("off", "désactivé")} · v{r.version} · {t(`sent ${r.runs} times`, `envoyé ${r.runs} fois`)}</p>
              {can ? (<>
                <RuleForm storeId={store.id} rule={r} fr={fr} />
                <form action={deleteAutomationAction}>
                  <input type="hidden" name="organizationId" value={store.id} />
                  <input type="hidden" name="id" value={r.id} />
                  <button type="submit" className="text-sm font-medium text-danger">{t("Delete", "Supprimer")}</button>
                </form>
              </>) : <p className="whitespace-pre-line text-sm">{r.message}</p>}
            </li>
          ))}
        </ul>
      ) : <p className="text-zinc-600">{t("No automatic messages yet.", "Aucun message automatique pour l'instant.")}</p>}
      {can ? (
        <section aria-labelledby="new" className="flex flex-col gap-3 rounded-xl border border-dashed border-line-strong p-4">
          <h2 id="new" className="font-semibold">{t("New automatic message", "Nouveau message automatique")}</h2>
          <RuleForm storeId={store.id} fr={fr} />
        </section>
      ) : null}
    </div>
  );
}

export default function AutomationsPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Automations searchParams={searchParams} /></Suspense>
    </main>
  );
}
