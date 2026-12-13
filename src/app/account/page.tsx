import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LoadingText } from "@/components/loading-text";
import { Icon, type IconName } from "@/components/dashboard/icons";
import { Panel, primaryButton, secondaryButton } from "@/components/dashboard/shell";
import { badgeLabels, formatCad } from "@/modules/sharing/format";
import { verificationLevel, type VerificationKind } from "@/modules/trust/levels";
import { listMyOrganizations } from "@/modules/vendors/service";
import { modeFromEnv } from "@/modules/integrations/registry";
import { verifiedKindsForCheckout } from "@/modules/trust/identity";
import { myPassport } from "@/modules/trust/track-record";
import { listMyActiveItems, listMyOrders, type MyActiveItem } from "@/modules/booking/orders";
import { myConversations } from "@/modules/messages/messages";
import { localTitle } from "@/lib/page-title";
import { ORDER_STATUS } from "../orders/status";

export const generateMetadata = localTitle("Your account", "Votre compte");

const LEVEL_NAMES = ["Guest", "Registered", "Contact verified", "Identity verified", "Business verified", "Category approved"];
const LEVEL_NAMES_FR = ["Invité", "Inscrit", "Coordonnées vérifiées", "Identité vérifiée", "Entreprise vérifiée", "Catégorie approuvée"];
const ROLE_FR: Record<string, string> = {
  owner: "propriétaire", manager: "gestionnaire", staff: "employé", warehouse: "entrepôt", delivery: "livraison", finance: "finances",
};
const TZ = "America/Moncton";

function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  return p.catch(() => fallback);
}

async function AccountView({ searchParams }: { searchParams: Promise<{ phone?: string }> }) {
  const { phone } = await searchParams;
  const user = await requireUser("/account");
  const supabase = await createSupabaseServerClient();
  const { data: badges } = await supabase.from("trust_badges").select("kind").eq("profile_id", user.id);
  const kinds = new Set((badges ?? []).map((b) => b.kind as VerificationKind));
  const level = verificationLevel({ registered: true, termsAccepted: Boolean(user.termsAcceptedVersion), verified: kinds });
  // Public badges never include test-mode checks. In test mode, also show what checkout sees.
  const testMode = modeFromEnv(process.env.STRIPE_IDENTITY_MODE) === "sandbox";
  const [orgs, checkoutList, active, orders, conversations, passport] = await Promise.all([
    listMyOrganizations(user.id),
    testMode ? verifiedKindsForCheckout(user.id, true) : Promise.resolve(null),
    safe(listMyActiveItems(user.id), []),
    safe(listMyOrders(user.id), []),
    safe(myConversations(), []),
    safe(myPassport(), null),
  ]);
  const checkoutKinds = checkoutList ? new Set(checkoutList as VerificationKind[]) : kinds;
  const testLevel = verificationLevel({ registered: true, termsAccepted: Boolean(user.termsAcceptedVersion), verified: checkoutKinds });
  const readyToRent = checkoutKinds.has("phone") && checkoutKinds.has("address");
  const fr = user.locale === "fr-CA";
  const t = (en: string, f: string) => (fr ? f : en);
  const levelName = (n: number) => (fr ? LEVEL_NAMES_FR[n] : LEVEL_NAMES[n]);
  const unread = conversations.reduce((n, c) => n + c.unread, 0);
  const completed = (passport?.completed_rentals ?? 0) + (passport?.completed_purchases ?? 0);
  const ratingAvg = passport?.rating_avg != null ? Number(passport.rating_avg) : null;

  const steps: { done: boolean; label: string; note: string; href?: string; icon: IconName }[] = [
    { done: checkoutKinds.has("email") || user.emailConfirmed, label: t("Email confirmed", "Courriel confirmé"), note: t("From the link we sent you", "Avec le lien que nous vous avons envoyé"), icon: "emails" },
    { done: checkoutKinds.has("phone"), label: t("Phone verified", "Téléphone vérifié"), note: t("A code by text message", "Un code par texto"), href: "/account/phone", icon: "phone" },
    { done: checkoutKinds.has("address"), label: t("Home address", "Adresse du domicile"), note: t("Kept private, never shown to stores", "Gardée privée, jamais montrée aux boutiques"), href: "/account/address", icon: "address" },
    { done: checkoutKinds.has("identity_document"), label: t("Photo ID", "Pièce d'identité"), note: t("Only for rentals with a deposit over $500", "Seulement pour les locations avec un dépôt de plus de 500 $"), href: "/account/verify", icon: "verify" },
  ];

  const date = (iso: string) => new Intl.DateTimeFormat(user.locale, { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }).format(new Date(iso));
  const time = (iso: string) => new Intl.DateTimeFormat(user.locale, { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(iso));

  return (
    <div className="flex flex-col gap-6">
      {phone === "verified" ? <p role="status" className="enter rounded-xl bg-kelp-soft px-4 py-3 text-ink">{t("Your phone is verified.", "Votre téléphone est vérifié.")}</p> : null}

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-zinc-500">{user.email}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t("Hi", "Bonjour")} {user.displayName.split(/\s+/)[0]}</h1>
          <Suspense fallback={null}><RewardPoints fr={user.locale === "fr-CA"} /></Suspense>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/browse" className={secondaryButton}><Icon name="listings" className="h-4 w-4" />{t("Browse items", "Parcourir")}</Link>
          <Link href="/requests/mine" className={secondaryButton}>{t("My requests", "Mes demandes")}</Link>
          {!readyToRent ? <Link href="/account/verify" className={primaryButton}><Icon name="insurance" className="h-4 w-4" />{t("Get ready to rent", "Préparez-vous à louer")}</Link> : null}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat href="/orders" label={t("In progress", "En cours")} value={String(active.length)} note={t("Requests, bookings and pick-ups", "Demandes, réservations et cueillettes")} />
        <Stat href="/orders" label={t("Unread messages", "Messages non lus")} value={String(unread)} note={t("From stores, on your orders", "Des boutiques, sur vos commandes")} />
        <Stat href="/account/passport" label={t("Trust level", "Niveau de confiance")} value={`${testMode && testLevel !== level ? testLevel : level}/5`} note={levelName(testMode && testLevel !== level ? testLevel : level)} />
        <Stat href="/account/passport" label={t("Stores' rating of you", "Note des boutiques")} value={ratingAvg ? ratingAvg.toFixed(1) : "–"}
          note={completed ? (fr ? `${completed} commande${completed > 1 ? "s" : ""} terminée${completed > 1 ? "s" : ""}` : `${completed} completed order${completed > 1 ? "s" : ""}`) : t("No completed orders yet", "Aucune commande terminée")} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="active" title={t("What's happening", "En ce moment")} link={<Link href="/orders" className="text-sm font-semibold text-rent hover:underline">{t("All orders", "Toutes les commandes")}</Link>}>
            {active.length === 0 ? (
              <div className="flex flex-col items-start gap-3 rounded-xl bg-fog px-4 py-5 text-zinc-600 sm:flex-row sm:items-center sm:justify-between">
                <p>{t("Nothing booked right now. Rent it, buy it or get it free from people nearby.", "Rien de réservé pour l'instant. Louez, achetez ou recevez gratuitement près de chez vous.")}</p>
                <Link href="/browse" className="shrink-0 font-semibold text-rent hover:underline">{t("Find something", "Trouver un article")}</Link>
              </div>
            ) : (
              <ul className="-mx-2 flex flex-col">
                {active.slice(0, 8).map((a, i) => {
                  const s = activeLine(a, fr, date, time);
                  return (
                    <li key={`${a.order_number}-${i}`}>
                      <Link href={`/orders/${a.order_number}`} className="group flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-fog">
                        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${s.tone}`}><Icon name={s.icon} className="h-5 w-5" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className={`mark ${a.kind === "rental" ? "mark-rent" : a.kind === "sale" ? "mark-buy" : "mark-give"}`} />
                            <span className="truncate font-medium text-ink">{a.title}</span>
                            {a.vendor_name ? <span className="hidden shrink-0 text-sm text-zinc-500 sm:inline">{a.vendor_name}</span> : null}
                          </span>
                          <span className="block text-sm text-zinc-600">{s.text}</span>
                        </span>
                        <Icon name="chevron" className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel id="recent" title={t("Recent orders", "Commandes récentes")}>
            {orders.length === 0 ? (
              <p className="text-zinc-600">{t("Your orders will show here.", "Vos commandes apparaîtront ici.")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {orders.slice(0, 5).map((o) => {
                  const s = ORDER_STATUS[o.status];
                  return (
                    <li key={o.order_number}>
                      <Link href={`/orders/${o.order_number}`} className="flex items-center gap-3 py-3 hover:text-rent">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-ink">{o.title}</span>
                          <span className="text-sm text-zinc-500">{o.order_number}, {date(o.created_at)}</span>
                        </span>
                        <span className={`hidden shrink-0 rounded-full px-2 py-0.5 text-xs sm:inline ${s?.tone ?? "bg-fog"}`}>{s ? (fr ? s.fr : s.en) : o.status}</span>
                        <span className="shrink-0 text-sm tabular-nums text-ink">{formatCad(o.total_charged_cents, user.locale)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="trust" title="Trust Passport" link={<span className="text-sm text-zinc-500">{t("Level", "Niveau")} {level}</span>}>
            <p className="mb-4 text-sm text-zinc-600">{t("Stores see these checks before they hand anything over. Do them once.", "Les boutiques voient ces vérifications avant de vous remettre un article. À faire une seule fois.")}</p>
            <ul className="flex flex-col gap-1">
              {steps.map((s) => {
                const body = (
                  <>
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${s.done ? "bg-kelp text-white" : "border-2 border-line-strong text-zinc-500"}`}>
                      <Icon name={s.done ? "check" : s.icon} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm font-medium ${s.done ? "text-zinc-600" : "text-ink"}`}>{s.label}</span>
                      <span className="block text-xs text-zinc-500">{s.note}</span>
                    </span>
                    {!s.done && s.href ? <Icon name="chevron" className="h-4 w-4 text-zinc-400" /> : null}
                  </>
                );
                return <li key={s.label}>{!s.done && s.href ? <Link href={s.href} className="flex items-center gap-3 rounded-lg py-2 hover:bg-fog">{body}</Link> : <div className="flex items-center gap-3 py-2">{body}</div>}</li>;
              })}
            </ul>
            {kinds.size ? (
              <ul className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-4">
                {badgeLabels([...kinds], user.locale).map((b) => <li key={b} className="rounded-full bg-kelp-soft px-2.5 py-1 text-xs font-medium text-kelp">{b}</li>)}
              </ul>
            ) : null}
            {testMode && testLevel !== level ? (
              <p className="mt-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-ink">{fr
                ? `Mode test : avec les vérifications de test, vous êtes au niveau ${testLevel} (${levelName(testLevel)}). Elles ne sont jamais affichées publiquement.`
                : `Test mode: with test checks you are level ${testLevel} (${levelName(testLevel)}). Test checks never show publicly.`}</p>
            ) : null}
            <Link href="/account/passport" className="mt-4 inline-block text-sm font-semibold text-rent hover:underline">{t("See what stores see", "Voir ce que voient les boutiques")}</Link>
          </Panel>

          <Panel id="selling" title={t("Selling and renting out", "Vendre et louer vos articles")}>
            {orgs.length ? (
              <ul className="mb-4 flex flex-col gap-2">
                {orgs.map((o) => (
                  <li key={o.id}>
                    <Link href={`/sell?store=${o.id}`} className="flex items-center gap-3 rounded-lg hover:bg-fog">
                      <span className="grid h-9 w-9 place-items-center rounded-lg bg-ink text-sm font-semibold text-white" aria-hidden="true">{o.display_name.charAt(0).toUpperCase()}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{o.display_name}</span>
                        <span className="block text-xs text-zinc-500 first-letter:uppercase">{fr ? ROLE_FR[o.role] ?? o.role : o.role}</span>
                      </span>
                      <Icon name="chevron" className="h-4 w-4 text-zinc-400" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-4 text-sm text-zinc-600">{t("Have things to rent out, sell or give away in New Brunswick? Open a free store in a few minutes.", "Vous avez des choses à louer, vendre ou donner au Nouveau-Brunswick? Ouvrez une boutique gratuite en quelques minutes.")}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Link href="/sell/onboarding" className={secondaryButton}>{orgs.length ? t("Open another store", "Ouvrir une autre boutique") : t("Open a store", "Ouvrir une boutique")}</Link>
              <Link href="/give" className={secondaryButton}>{t("Give something away", "Donner un article")}</Link>
            </div>
          </Panel>

          <Link href="/account/privacy" className="lift flex items-center gap-3 rounded-2xl border border-line bg-white p-5">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-fog text-zinc-700"><Icon name="privacy" className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-ink">{t("Your data and privacy", "Vos données et votre vie privée")}</span>
              <span className="block text-sm text-zinc-500">{t("Download your data or close your account", "Téléchargez vos données ou fermez votre compte")}</span>
            </span>
            <Icon name="chevron" className="h-4 w-4 text-zinc-400" />
          </Link>
        </div>
      </div>
    </div>
  );
}

/** One plain sentence for where an item stands, with an icon and colour. */
function activeLine(a: MyActiveItem, fr: boolean, date: (iso: string) => string, time: (iso: string) => string): { text: string; icon: IconName; tone: string } {
  const t = (en: string, f: string) => (fr ? f : en);
  if (a.kind !== "rental") {
    return a.kind === "giveaway"
      ? { text: t("Claimed. Pick it up", "Réservé. Allez le chercher"), icon: "heart", tone: "bg-give-soft text-give" }
      : { text: t("Paid. Ready for pick-up", "Payé. Prêt pour la cueillette"), icon: "listings", tone: "bg-buy-soft text-buy" };
  }
  const s = a.booking_status;
  if (s === "requested") return { text: t("Request sent, waiting for the store's answer", "Demande envoyée, en attente de la boutique"), icon: "clock", tone: "bg-warn-soft text-warn" };
  if (s === "pending_payment" || a.order_status === "pending_payment") return { text: t("Approved. Pay within 24 hours to keep it", "Approuvé. Payez dans les 24 heures pour le garder"), icon: "payouts", tone: "bg-warn-soft text-warn" };
  if (s === "pending_verification" || a.order_status === "pending_verification") return { text: t("Waiting for your verification", "En attente de votre vérification"), icon: "verify", tone: "bg-warn-soft text-warn" };
  if ((s === "active" || s === "return_due") && a.ends_at) return { text: fr ? `Chez vous. À rendre le ${date(a.ends_at)} à ${time(a.ends_at)}` : `With you. Return by ${date(a.ends_at)}, ${time(a.ends_at)}`, icon: "clock", tone: "bg-rent-soft text-rent" };
  if (a.starts_at) return { text: fr ? `Réservé. Cueillette le ${date(a.starts_at)} à ${time(a.starts_at)}` : `Booked. Pick up ${date(a.starts_at)}, ${time(a.starts_at)}`, icon: "orders", tone: "bg-rent-soft text-rent" };
  return { text: t("Booked", "Réservé"), icon: "orders", tone: "bg-rent-soft text-rent" };
}

function Stat({ href, label, value, note }: { href: string; label: string; value: string; note: string }) {
  return (
    <Link href={href} className="lift flex flex-col gap-1 rounded-2xl border border-line bg-white p-4 sm:p-5">
      <span className="text-sm text-zinc-600">{label}</span>
      <span className="text-2xl font-semibold tracking-tight text-ink tabular-nums sm:text-[28px]">{value}</span>
      <span className="text-xs text-zinc-500 sm:text-sm">{note}</span>
    </Link>
  );
}

export default function AccountPage(props: { searchParams: Promise<{ phone?: string }> }) {
  return (
    <main className="w-full max-w-6xl">
      <Suspense fallback={<LoadingText en="Loading your account…" fr="Chargement de votre compte…" />}>
        <AccountView searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function RewardPoints({ fr }: { fr: boolean }) {
  const { data } = await (await createSupabaseServerClient()).rpc("my_reward_points");
  const points = typeof data === "number" ? data : 0;
  return (
    <p className="text-sm text-zinc-600" title={fr ? "1 point par dollar sur les commandes terminées. L'échange de points arrive bientôt." : "1 point per dollar on completed orders. Spending points is coming soon."}>
      {fr ? `${points} points de récompense` : `${points} reward points`}
    </p>
  );
}
