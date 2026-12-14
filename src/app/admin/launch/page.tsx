import Link from "next/link";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { SetupProblem } from "../setup-problem";
import { clearAllDataAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Clear data for launch", robots: { index: false } };

type SP = Promise<{ notice?: string; accounts?: string; stores?: string; listings?: string; orders?: string; files?: string }>;
interface Preview { members: number; staff: number; stores: number; listings: number; orders: number; messages: number; requests: number; reviews: number; live_payments: number; live_orders: number }

const NOTICES: Record<string, [string, string]> = {
  not_authorized: ["Only a super admin can clear the data.", "Seul un super administrateur peut effacer les données."], confirm_text: ["Type CLEAR ALL DATA exactly, in capitals.", "Tapez exactement CLEAR ALL DATA, en majuscules."],
  confirm_box: ["Tick the box to confirm you understand this can't be undone.", "Cochez la case pour confirmer que vous comprenez que c'est irréversible."],
  live_payments_exist: ["Refused: real (non-test) payments exist. Real money needs its records, so the data can't be cleared now.", "Refusé : de vrais paiements (hors test) existent. L'argent réel exige ses registres; les données ne peuvent donc pas être effacées maintenant."],
  failed: ["That didn't work and nothing was changed. Please try again.", "Ça n'a pas fonctionné et rien n'a été modifié. Veuillez réessayer."],
};

async function Launch({ searchParams }: { searchParams: SP }) {
  const { user, roles } = await requireStaff("/admin/launch");
  const { fr, t } = await staffT();
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const sp = await searchParams;
  const superAdmin = hasAny(roles, ["super_admin"]);
  const { data, error } = superAdmin ? await createSupabaseAdminClient().rpc("data_reset_preview", { p_staff: user.id }) : { data: null, error: null };
  if (error) return <SetupProblem detail={`${t("The database needs migration 0074 first.", "La base de données a d'abord besoin de la migration 0074.")} ${error.message}`} />;
  const p = data as Preview | null;
  const blocked = p ? p.live_payments > 0 || p.live_orders > 0 : true;

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="text-zinc-600 underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight">{t("Clear all data for launch", "Effacer toutes les données avant le lancement")}</h1>
        <p className="text-zinc-600">{t("Start production with a clean marketplace: every test account, store, listing, order, message, request, review and uploaded photo is deleted. This can't be undone.", "Lancez la production avec un marché propre : chaque compte, boutique, annonce, commande, message, demande, avis et photo de test est supprimé. C'est irréversible.")}</p>
      </header>

      {sp.notice === "done" ? (
        <p role="status" className="rounded-xl border border-kelp/30 bg-kelp-soft p-4 text-ink">
          {t(`Done. Deleted ${sp.accounts} accounts, ${sp.stores} stores, ${sp.listings} listings, ${sp.orders} orders and ${sp.files} uploaded files. Staff accounts, settings and site content were kept.`, `Terminé. Supprimé : ${sp.accounts} comptes, ${sp.stores} boutiques, ${sp.listings} annonces, ${sp.orders} commandes et ${sp.files} fichiers téléversés. Les comptes du personnel, les réglages et le contenu du site ont été conservés.`)}
        </p>
      ) : sp.notice && NOTICES[sp.notice] ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{NOTICES[sp.notice][fr ? 1 : 0]}</p> : null}

      {!superAdmin ? <p className="rounded-xl bg-fog p-4">{t("Only a super admin can use this page.", "Seul un super administrateur peut utiliser cette page.")}</p> : p ? (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <section className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-white p-5">
              <h2 className="font-semibold text-red-800">{t("Will be deleted", "Sera supprimé")}</h2>
              <ul className="grid grid-cols-2 gap-2 text-sm">
                {([[t("Member accounts", "Comptes de membres"), p.members], [t("Stores", "Boutiques"), p.stores], [t("Listings", "Annonces"), p.listings], [t("Orders", "Commandes"), p.orders], [t("Messages", "Messages"), p.messages], [t("Requests", "Demandes"), p.requests], [t("Reviews", "Avis"), p.reviews]] as const).map(([k, v]) => (
                  <li key={k} className="flex justify-between rounded-lg bg-fog px-3 py-2"><span>{k}</span><span className="font-semibold tabular-nums">{v}</span></li>
                ))}
              </ul>
              <p className="text-sm text-zinc-600">{t("Also: carts, bookings, deposits, test payments and refunds, store ledgers and payouts, share and visit stats, verifications, AI drafts and run logs, the audit log, and all uploaded photos and documents.", "Aussi : paniers, réservations, dépôts, paiements et remboursements de test, registres et versements des boutiques, statistiques de partage et de visites, vérifications, brouillons et journaux d'IA, journal d'audit, et toutes les photos et pièces téléversées.")}</p>
            </section>
            <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
              <h2 className="font-semibold text-kelp">{t("Will be kept", "Sera conservé")}</h2>
              <ul className="list-disc pl-5 text-sm text-zinc-700">
                <li>{t(`Staff accounts and roles (${p.staff} staff)`, `Comptes et rôles du personnel (${p.staff} personnes)`)}</li>
                <li>{t("Categories, filters and the product catalog", "Catégories, filtres et catalogue de produits")}</li>
                <li>{t("Site content, FAQs, banners, menus, logo and settings", "Contenu du site, FAQ, bannières, menus, logo et réglages")}</li>
                <li>{t("Plans, commission, sign-up questions, agreement templates", "Forfaits, commission, questions d'inscription, modèles d'entente")}</li>
                <li>{t("AI agent setup and your outreach list", "Configuration des agents IA et votre liste de démarchage")}</li>
                <li>{t("The platform's own ledger accounts and corporate insurance records", "Les comptes du grand livre de la plateforme et les dossiers d'assurance de l'entreprise")}</li>
              </ul>
            </section>
          </div>

          {blocked ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
              {t(`Clearing is locked: ${p.live_payments} real payment(s) and ${p.live_orders} real paid order(s) exist. Once real money has moved, its records must be kept.`, `L'effacement est verrouillé : ${p.live_payments} vrai(s) paiement(s) et ${p.live_orders} vraie(s) commande(s) payée(s) existent. Une fois que de l'argent réel a circulé, ses registres doivent être conservés.`)}
            </p>
          ) : (
            <form action={clearAllDataAction} className="flex flex-col gap-4 rounded-2xl border-2 border-red-300 bg-white p-5 sm:p-6">
              <h2 className="text-lg font-semibold text-red-800">{t("Confirm", "Confirmer")}</h2>
              <label className="flex items-start gap-2 text-[15px]"><input type="checkbox" name="understand" required className="mt-1 size-4" /> {t("I understand everything listed above is deleted for good, and that this is only for the switch to production.", "Je comprends que tout ce qui est énuméré ci-dessus est supprimé pour de bon, et que c'est seulement pour le passage à la production.")}</label>
              <label className="flex flex-col gap-1.5 text-sm font-medium"><span>{t("Type", "Tapez")} <span className="font-mono font-bold">CLEAR ALL DATA</span> {t("to confirm", "pour confirmer")}</span>
                <input name="confirm" required autoComplete="off" spellCheck={false} pattern="CLEAR ALL DATA" className="h-11 max-w-sm rounded-lg border border-line-strong px-3 font-mono" />
              </label>
              <button className="press inline-flex h-12 w-fit items-center rounded-lg bg-red-700 px-6 font-semibold text-white hover:bg-red-800">{t("Clear all data", "Effacer toutes les données")}</button>
              <p className="text-sm text-zinc-600">{t("Tip: download what you want to keep first (Reports, Site content). The reset is recorded in the audit log.", "Conseil : téléchargez d'abord ce que vous voulez garder (Rapports, Contenu du site). La remise à zéro est consignée dans le journal d'audit.")}</p>
            </form>
          )}
        </>
      ) : null}
    </div>
  );
}

export default function Page(props: { searchParams: SP }) {
  return <main className="w-full"><Suspense fallback={<p className="text-zinc-500">…</p>}><Launch {...props} /></Suspense></main>;
}
