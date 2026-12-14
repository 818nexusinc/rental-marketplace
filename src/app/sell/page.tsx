import Link from "next/link";
import { FitImage } from "@/components/fit-image";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SharePanel } from "@/components/share-panel";
import { LoadingText } from "@/components/loading-text";
import { Icon, type IconName } from "@/components/dashboard/icons";
import { Panel, primaryButton, secondaryButton } from "@/components/dashboard/shell";
import { requireUser } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { publicStorageUrl } from "@/lib/supabase/public";
import { formatCad, type Locale } from "@/modules/sharing/format";
import { getActiveStore, getShareStats } from "@/modules/vendors/service";
import { requestsForStore } from "@/modules/requests/service";
import { StoreTips } from "./store-tips";
import { locateStore } from "@/modules/geo/stores";
import { myConversations } from "@/modules/messages/messages";
import { listBookingRequests, listVendorBookings } from "@/modules/booking/handover";
import { listVendorSales } from "@/modules/booking/sales";
import { listMyListings } from "@/modules/listings/service";
import { listStoreReviews } from "@/modules/reviews/reviews";
import { storePayoutStatement } from "@/modules/vendors/payout-statement";
import { monctonToday } from "@/modules/vendors/payout-statement-format";
import { listStoreCertificates } from "@/modules/protection/insurance";

export const generateMetadata = localTitle("Your store", "Votre boutique");

const CHANNEL_NAMES: Record<string, string> = {
  facebook: "Facebook", instagram: "Instagram", whatsapp: "WhatsApp", x: "X", linkedin: "LinkedIn", pinterest: "Pinterest",
  tiktok: "TikTok", email: "Email", sms: "Text message", copy_link: "Copied link", native: "Phone share", qr: "QR code", other: "Other",
};
const CHANNEL_NAMES_FR: Record<string, string> = {
  email: "Courriel", sms: "Texto", copy_link: "Lien copié", native: "Partage du téléphone", qr: "Code QR", other: "Autre",
};

type SP = Promise<{ store?: string; welcome?: string }>;
const TZ = "America/Moncton";

/** YYYY-MM-DD of a timestamp, in Moncton. */
function localDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function lastDay(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** The request time (kept out of render helpers so lint sees one clock read). */
function currentTime(): Date {
  return new Date();
}

/** Never let one slow or failing panel take the whole overview down. */
function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  return p.catch(() => fallback);
}

interface Task { key: string; icon: IconName; tone: "danger" | "warn" | "rent" | "plain"; title: string; detail: string; href: string; cta: string }
interface AgendaEvent { at: string; date: string; kind: "pickup" | "return"; title: string; order: string; delivery: boolean }

async function Overview({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell");
  const { store: storeId, welcome } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store: org } = active;
  const locale: Locale = user.locale;
  const fr = locale === "fr-CA";
  const t = translator(locale);
  const q = `store=${org.id}`;

  const today = monctonToday();
  const thisMonth = today.slice(0, 7);
  const firstMonth = shiftMonth(thisMonth, -5);

  const [bookings, sales, requests, listings, conversations, reviews, statement, stats, located, certificates] = await Promise.all([
    safe(listVendorBookings(org.id), []),
    safe(listVendorSales(org.id), []),
    safe(listBookingRequests(org.id), []),
    safe(listMyListings(org.id), []),
    safe(myConversations(org.id), []),
    safe(listStoreReviews(org.id), []),
    safe(storePayoutStatement(org.id, `${firstMonth}-01`, lastDay(thisMonth)), []),
    safe(getShareStats(org.id), []),
    safe(locateStore(org.id), null),
    safe(listStoreCertificates(org.id), []),
  ]);

  const nowDate = currentTime();
  const now = nowDate.getTime();
  const toHandOver = bookings.filter((b) => b.booking_status === "confirmed");
  const outNow = bookings.filter((b) => b.booking_status === "active");
  const overdue = outNow.filter((b) => new Date(b.ends_at).getTime() < now);
  const dueToday = outNow.filter((b) => localDate(b.ends_at) === today && new Date(b.ends_at).getTime() >= now);
  const pickupsToday = toHandOver.filter((b) => localDate(b.starts_at) <= today);
  const salesWaiting = sales.filter((s) => s.sale_status === "confirmed");
  const problems = bookings.filter((b) => b.booking_status === "disputed");
  const unread = conversations.reduce((n, c) => n + c.unread, 0);
  const published = reviews.filter((r) => r.status === "published");
  const unanswered = published.filter((r) => !r.vendor_reply);
  const rating = published.length ? published.reduce((n, r) => n + r.rating, 0) / published.length : null;
  const live = listings.filter((l) => l.status === "published");
  const drafts = listings.filter((l) => l.status === "draft" || l.status === "paused");
  const insured = certificates.some((c) => c.review_status === "verified");

  // Earnings: what reached the store's bank each month, less anything taken back for refunds.
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(firstMonth, i));
  const byMonth = new Map(months.map((m) => [m, 0]));
  for (const r of statement) {
    const m = r.happened_at.slice(0, 7);
    if (byMonth.has(m)) byMonth.set(m, byMonth.get(m)! + r.amount_cents);
  }
  const earnedThisMonth = byMonth.get(thisMonth) ?? 0;
  const earnedLastMonth = byMonth.get(shiftMonth(thisMonth, -1)) ?? 0;
  const pendingCents = [...toHandOver, ...outNow].reduce((n, b) => n + b.subtotal_cents - b.commission_cents, 0)
    + salesWaiting.reduce((n, s) => n + s.subtotal_cents - s.commission_cents, 0);

  const day = (iso: string) => new Intl.DateTimeFormat(locale, { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }).format(new Date(iso));
  const time = (iso: string) => new Intl.DateTimeFormat(locale, { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(iso));

  const tasks: Task[] = [];
  const tidy = (x: string) => x.replace(/\.\./g, ".");
  for (const b of overdue) tasks.push({ key: `late-${b.booking_id}`, icon: "clock", tone: "danger", title: t(`${b.title} is late`, `${b.title} est en retard`),
    detail: t(`Was due back ${day(b.ends_at)}. Order ${b.order_number}.`, `Devait revenir le ${day(b.ends_at)}. Commande ${b.order_number}.`), href: `/sell/orders?${q}`, cta: t("Record return", "Enregistrer le retour") });
  for (const b of problems) tasks.push({ key: `problem-${b.booking_id}`, icon: "cases", tone: "danger", title: t(`Problem reported on ${b.title}`, `Problème signalé : ${b.title}`),
    detail: t("Our team is looking at it. Add condition photos if you haven't yet.", "Notre équipe s'en occupe. Ajoutez des photos de l'état si ce n'est pas déjà fait."), href: `/sell/orders?${q}`, cta: t("Open", "Ouvrir") });
  for (const r of requests) {
    const due = new Date(new Date(r.requested_at).getTime() + 24 * 3600_000).toISOString();
    tasks.push({ key: `req-${r.booking_id}`, icon: "orders", tone: "warn", title: t(`Booking request: ${r.title}`, `Demande de réservation : ${r.title}`),
      detail: t(`${day(r.starts_at)} to ${day(r.ends_at)}. Answer by ${day(due)}, ${time(due)}.`, `Du ${day(r.starts_at)} au ${day(r.ends_at)}. Répondez avant le ${day(due)}, ${time(due)}.`),
      href: `/sell/orders?${q}`, cta: t("Answer", "Répondre") });
  }
  for (const b of pickupsToday) tasks.push({ key: `pick-${b.booking_id}`, icon: "store", tone: "rent", title: t(`Hand over ${b.title}`, `Remettre ${b.title}`),
    detail: t(`${b.delivery ? "You deliver it" : "Pick-up"} ${localDate(b.starts_at) < today ? `since ${day(b.starts_at)}` : `today at ${time(b.starts_at)}`}. Take condition photos first.`,
      `${b.delivery ? "Vous le livrez" : "Cueillette"} ${localDate(b.starts_at) < today ? `depuis le ${day(b.starts_at)}` : `aujourd'hui à ${time(b.starts_at)}`}. Prenez d'abord des photos de l'état.`),
    href: `/sell/orders?${q}`, cta: t("Hand over", "Remettre") });
  for (const b of dueToday) tasks.push({ key: `due-${b.booking_id}`, icon: "clock", tone: "plain", title: t(`${b.title} comes back today`, `${b.title} revient aujourd'hui`),
    detail: t(`Due by ${time(b.ends_at)}. Order ${b.order_number}.`, `Au plus tard à ${time(b.ends_at)}. Commande ${b.order_number}.`), href: `/sell/orders?${q}`, cta: t("Check in", "Enregistrer") });
  for (const s of salesWaiting.slice(0, 5)) tasks.push({ key: `sale-${s.fulfilment_id}`, icon: s.giveaway ? "heart" : "listings", tone: "plain",
    title: s.giveaway ? t(`${s.title} was claimed`, `${s.title} a été réservé`) : t(`${s.title} was bought`, `${s.title} a été acheté`),
    detail: t(`${s.delivery ? "Deliver it" : "Waiting for pick-up"} since ${day(s.ordered_at)}. Order ${s.order_number}.`, `${s.delivery ? "À livrer" : "En attente de cueillette"} depuis le ${day(s.ordered_at)}. Commande ${s.order_number}.`),
    href: `/sell/orders?${q}`, cta: t("Mark picked up", "Marquer récupéré") });
  if (unread) tasks.push({ key: "unread", icon: "messages", tone: "rent", title: fr ? `${unread} message${unread > 1 ? "s" : ""} non lu${unread > 1 ? "s" : ""}` : `${unread} unread message${unread > 1 ? "s" : ""}`,
    detail: t("Customers asking about pick-up, delivery or the item.", "Des clients posent des questions sur la cueillette, la livraison ou l'article."), href: `/sell/messages?${q}`, cta: t("Reply", "Répondre") });
  if (unanswered.length) tasks.push({ key: "reviews", icon: "reviews", tone: "plain", title: fr ? `${unanswered.length} avis sans réponse` : `${unanswered.length} review${unanswered.length > 1 ? "s" : ""} without a reply`,
    detail: t("A short thank-you helps the next customer decide.", "Un petit merci aide le prochain client à se décider."), href: `/sell/reviews?${q}`, cta: t("Reply", "Répondre") });

  const weekEnd = shiftDate(today, 7);
  const agenda: AgendaEvent[] = [
    ...toHandOver.filter((b) => localDate(b.starts_at) > today && localDate(b.starts_at) <= weekEnd)
      .map((b) => ({ at: b.starts_at, date: localDate(b.starts_at), kind: "pickup" as const, title: b.title, order: b.order_number, delivery: !!b.delivery })),
    ...outNow.filter((b) => localDate(b.ends_at) > today && localDate(b.ends_at) <= weekEnd)
      .map((b) => ({ at: b.ends_at, date: localDate(b.ends_at), kind: "return" as const, title: b.title, order: b.order_number, delivery: !!b.delivery })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const agendaDays = [...new Set(agenda.map((e) => e.date))];

  const setup = [
    { done: live.length > 0, label: t("Publish your first item", "Publiez votre premier article"), href: `/sell/listings/new?${q}` },
    { done: org.payouts_enabled, label: t("Set up payouts so you get paid", "Configurez les versements pour être payé"), href: `/sell/payouts?${q}` },
    { done: stats.some((s) => s.shares > 0), label: t("Share your store link", "Partagez le lien de votre boutique"), href: "#share" },
    { done: insured, label: t("Add your insurance certificate", "Ajoutez votre certificat d'assurance"), href: `/sell/insurance?${q}` },
  ];
  const setupDone = setup.filter((s) => s.done).length;

  const hour = Number(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(nowDate));
  const hello = hour < 12 ? t("Good morning", "Bonjour") : hour < 18 ? t("Good afternoon", "Bon après-midi") : t("Good evening", "Bonsoir");
  const firstName = user.displayName.split(/\s+/)[0];
  const baseUrl = siteUrl();
  const storeUrl = org.handle ? `${baseUrl.replace(/\/$/, "")}/v/${org.handle}` : null;
  const todayLabel = new Intl.DateTimeFormat(locale, { timeZone: TZ, weekday: "long", month: "long", day: "numeric" }).format(nowDate);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-500 first-letter:uppercase">{todayLabel}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{hello}{firstName ? `, ${firstName}` : ""}</h1>
          <p className="mt-1 text-zinc-600">
            {tasks.length === 0
              ? t("Nothing needs you right now. Your store is running.", "Rien ne vous attend pour l'instant. Votre boutique roule.")
              : fr ? `${tasks.length} chose${tasks.length > 1 ? "s" : ""} à faire pour ${org.display_name}.` : `${tasks.length} thing${tasks.length > 1 ? "s" : ""} to do for ${org.display_name}.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {storeUrl ? <a href={storeUrl} className={secondaryButton}><Icon name="store" className="h-4 w-4" />{t("View store", "Voir la boutique")}</a> : null}
          <Link href={`/sell/listings/new?${q}`} className={`${primaryButton} lg:hidden`}><Icon name="plus" className="h-4 w-4" />{t("Add an item", "Ajouter un article")}</Link>
        </div>
      </header>

      {listings.length < 5 ? (
        <Link href={`/sell/import?${q}`} className="group flex items-center gap-4 rounded-2xl bg-[#1877F2]/10 p-4 ring-1 ring-[#1877F2]/20 transition hover:ring-[#1877F2]/50">
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-[#1877F2] text-white">
            <svg viewBox="0 0 24 24" className="size-6" fill="currentColor"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3Z" /></svg>
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold text-ink">{t("Selling on Facebook Marketplace? Bring it all here in one click", "Vous vendez sur Facebook Marketplace? Apportez tout ici en un clic")}</span>
            <span className="text-sm text-zinc-700">{t("Every listing, with its description, price and photos, arrives as a draft you check.", "Chaque annonce, avec sa description, son prix et ses photos, arrive en brouillon à vérifier.")}</span>
          </span>
          <span aria-hidden="true" className="font-semibold text-[#1877F2] transition-transform group-hover:translate-x-0.5">→</span>
        </Link>
      ) : null}
      <Suspense fallback={null}><StoreTips orgId={org.id} fr={fr} /></Suspense>
      <Suspense fallback={null}><StoreRequests orgId={org.id} fr={fr} /></Suspense>

      {welcome ? (
        <p role="status" className="enter rounded-xl bg-kelp-soft px-4 py-3 text-ink">
          {t("Your store is live. Share your link below so your followers can find you.", "Votre boutique est en ligne. Partagez votre lien ci-dessous pour que vos abonnés vous trouvent.")}
        </p>
      ) : null}
      {!org.payouts_enabled ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-ink">
          <p>{t("Customers can't pay you until payouts are set up. It takes about five minutes with Stripe.", "Les clients ne peuvent pas vous payer tant que les versements ne sont pas configurés. Comptez environ cinq minutes avec Stripe.")}</p>
          <Link href={`/sell/payouts?${q}`} className="font-semibold text-ink underline">{t("Set up payouts", "Configurer les versements")}</Link>
        </div>
      ) : org.payout_details_due ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-ink">
          <p>{t("Stripe needs a few more details to keep your payouts going.", "Stripe a besoin de quelques détails de plus pour continuer vos versements.")}</p>
          <Link href={`/sell/payouts?${q}`} className="font-semibold text-ink underline">{t("Add details", "Ajouter les détails")}</Link>
        </div>
      ) : null}
      {located === "check_address" || located === "not_found" ? (
        <p role="status" className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-ink">
          {t("We couldn't match your pick-up address exactly on the map, so “near me” searches may place your store roughly. Check the street and postal code; contact us if they're right.",
            "Nous n'avons pas pu situer exactement votre adresse de cueillette sur la carte; les recherches « près de moi » pourraient placer votre boutique approximativement. Vérifiez la rue et le code postal, et écrivez-nous s'ils sont exacts.")}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat href={`/sell/payouts/statement?${q}`} label={t("Paid to you this month", "Versé ce mois-ci")} value={formatCad(earnedThisMonth, locale)}
          note={earnedLastMonth || earnedThisMonth ? <Trend now={earnedThisMonth} before={earnedLastMonth} fr={fr} /> : t("After each return or pick-up", "Après chaque retour ou cueillette")} />
        <Stat href={`/sell/orders?${q}`} label={t("On its way to you", "En route vers vous")} value={formatCad(pendingCents, locale)}
          note={t("From orders not finished yet", "Des commandes pas encore terminées")} />
        <Stat href={`/sell/orders?${q}`} label={t("Orders to handle", "Commandes à traiter")} value={String(requests.length + toHandOver.length + salesWaiting.length)}
          note={fr ? `${outNow.length} en location en ce moment` : `${outNow.length} out on rent right now`} tone={overdue.length ? "danger" : undefined} />
        <Stat href={`/sell/reviews?${q}`} label={t("Customer rating", "Note des clients")} value={rating ? rating.toFixed(1) : "–"}
          note={published.length ? (fr ? `Sur ${published.length} avis` : `From ${published.length} review${published.length > 1 ? "s" : ""}`) : t("No reviews yet", "Aucun avis pour l'instant")} star={!!rating} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="todo" title={t("Needs your attention", "À faire")} link={tasks.length ? <span className="text-sm text-zinc-500">{tasks.length}</span> : null}>
            {tasks.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl bg-fog px-4 py-5 text-zinc-600">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-kelp-soft text-kelp"><Icon name="check" className="h-5 w-5" /></span>
                {t("All caught up. New requests, pick-ups and messages will show up here.", "Tout est à jour. Les nouvelles demandes, cueillettes et messages apparaîtront ici.")}
              </div>
            ) : (
              <ul className="-mx-2 flex flex-col">
                {tasks.slice(0, 8).map((task) => (
                  <li key={task.key}>
                    <Link href={task.href} className="group flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-fog">
                      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${TONE[task.tone]}`}><Icon name={task.icon} className="h-5 w-5" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink">{task.title}</span>
                        <span className="block text-sm text-zinc-600">{tidy(task.detail)}</span>
                      </span>
                      <span className="hidden shrink-0 items-center gap-1 text-sm font-semibold text-rent sm:flex">{task.cta}<Icon name="chevron" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {tasks.length > 8 ? <Link href={`/sell/orders?${q}`} className="mt-2 inline-block text-sm font-semibold text-rent hover:underline">{fr ? `Voir les ${tasks.length - 8} autres` : `See ${tasks.length - 8} more`}</Link> : null}
          </Panel>

          <Panel id="week" title={t("Coming up this week", "Cette semaine")} link={<Link href={`/sell/orders?${q}`} className="text-sm font-semibold text-rent hover:underline">{t("All orders", "Toutes les commandes")}</Link>}>
            {agenda.length === 0 ? (
              <p className="text-zinc-600">{t("No pick-ups or returns in the next 7 days.", "Aucune cueillette ni aucun retour dans les 7 prochains jours.")}</p>
            ) : (
              <ol className="flex flex-col gap-4">
                {agendaDays.map((d) => (
                  <li key={d} className="grid grid-cols-[64px_1fr] gap-3">
                    <DayChip date={d} locale={locale} />
                    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
                      {agenda.filter((e) => e.date === d).map((e) => (
                        <li key={`${e.kind}-${e.order}-${e.at}`} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                          <span className="w-16 shrink-0 tabular-nums text-zinc-500">{time(e.at)}</span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${e.kind === "pickup" ? "bg-rent-soft text-rent-dark" : "bg-fog text-zinc-700"}`}>
                            {e.kind === "pickup" ? (e.delivery ? t("Deliver", "Livrer") : t("Pick-up", "Cueillette")) : (e.delivery ? t("Collect", "Récupérer") : t("Return", "Retour"))}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium text-ink">{e.title}</span>
                          <span className="hidden shrink-0 text-zinc-500 sm:block">{e.order}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </Panel>

          <Panel id="earnings" title={t("Paid to you, last 6 months", "Versé, 6 derniers mois")}
            link={<Link href={`/sell/payouts/statement?${q}`} className="text-sm font-semibold text-rent hover:underline">{t("Statement", "Relevé")}</Link>}>
            <EarningsChart months={months} values={months.map((m) => byMonth.get(m) ?? 0)} locale={locale} current={thisMonth} />
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {setupDone < setup.length ? (
            <Panel id="setup" title={t("Finish setting up", "Terminez la configuration")} link={<span className="text-sm tabular-nums text-zinc-500">{setupDone}/{setup.length}</span>}>
              <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-fog" aria-hidden="true">
                <div className="h-full rounded-full bg-kelp" style={{ width: `${(setupDone / setup.length) * 100}%` }} />
              </div>
              <ul className="flex flex-col gap-1">
                {setup.map((s) => (
                  <li key={s.label}>
                    {s.done ? (
                      <span className="flex items-center gap-3 py-1.5 text-sm text-zinc-500 line-through decoration-zinc-300">
                        <span className="grid h-6 w-6 place-items-center rounded-full bg-kelp text-white"><Icon name="check" className="h-3.5 w-3.5" /></span>{s.label}
                      </span>
                    ) : (
                      <Link href={s.href} className="flex items-center gap-3 rounded-lg py-1.5 text-sm font-medium text-ink hover:text-rent">
                        <span className="h-6 w-6 rounded-full border-2 border-line-strong" aria-hidden="true" />{s.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel id="items" title={t("Your items", "Vos articles")} link={<Link href={`/sell/listings?${q}`} className="text-sm font-semibold text-rent hover:underline">{t("Manage", "Gérer")}</Link>}>
            <p className="mb-4 flex gap-4 text-sm text-zinc-600">
              <span><strong className="text-ink tabular-nums">{live.length}</strong> {t("live", "en ligne")}</span>
              <span><strong className="text-ink tabular-nums">{drafts.length}</strong> {t("drafts or paused", "brouillons ou en pause")}</span>
            </p>
            {listings.length === 0 ? (
              <Link href={`/sell/listings/new?${q}`} className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-zinc-600 hover:border-rent hover:text-rent">
                <Icon name="plus" className="h-6 w-6" />{t("Add your first item. You get a link to share right away.", "Ajoutez votre premier article. Vous obtenez tout de suite un lien à partager.")}
              </Link>
            ) : (
              <ul className="flex flex-col gap-3">
                {listings.slice(0, 4).map((l) => (
                  <li key={l.id}>
                    <Link href={`/sell/listings/${l.id}?${q}`} className="flex items-center gap-3 rounded-lg hover:bg-fog">
                      {l.photo_paths[0] ? (
                        <FitImage src={publicStorageUrl(l.photo_paths[0])} alt="" className="h-12 w-12 shrink-0 rounded-lg" />
                      ) : <span className="h-12 w-12 shrink-0 rounded-lg bg-fog" aria-hidden="true" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{l.title}</span>
                        <span className="flex items-center gap-1.5 text-xs text-zinc-500">
                          {l.offers.some((o) => o.offer_type === "rent" && o.is_active) ? <span className="mark mark-rent" /> : null}
                          {l.offers.some((o) => o.offer_type === "sale" && o.is_active && o.sale_price_cents !== 0) ? <span className="mark mark-buy" /> : null}
                          {l.offers.some((o) => o.offer_type === "sale" && o.is_active && o.sale_price_cents === 0) ? <span className="mark mark-give" /> : null}
                          {LISTING_STATUS[l.status]?.[fr ? 1 : 0] ?? l.status}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {org.handle ? (
            <section id="share" aria-label={t("Share your store", "Partagez votre boutique")} className="rounded-2xl border border-line bg-white p-5 sm:p-6">
              <SharePanel baseUrl={baseUrl} target={{ kind: "storefront", handle: org.handle }} text={fr ? `Découvrez ${org.display_name}` : `Check out ${org.display_name}`} imagePath={`/v/${org.handle}/opengraph-image`} locale={locale} framed={false} />
            </section>
          ) : null}

          <Panel id="reach" title={t("Where visitors come from", "D'où viennent vos visiteurs")}>
            {stats.length === 0 ? (
              <p className="text-sm text-zinc-600">{t("No visits from shared links yet. Each platform gets its own link, so you'll see here which one brings people in.", "Aucune visite par vos liens partagés pour l'instant. Chaque plateforme a son propre lien : vous verrez ici laquelle vous amène du monde.")}</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead><tr className="border-b border-line text-zinc-500"><th className="py-2 font-medium">{t("Platform", "Plateforme")}</th><th className="py-2 text-right font-medium">{t("Visits", "Visites")}</th><th className="py-2 text-right font-medium">{t("Orders", "Commandes")}</th></tr></thead>
                <tbody>
                  {stats.map((s) => (
                    <tr key={s.channel} className="border-b border-line last:border-0">
                      <td className="py-2">{(fr ? CHANNEL_NAMES_FR[s.channel] : undefined) ?? CHANNEL_NAMES[s.channel] ?? s.channel}</td>
                      <td className="py-2 text-right tabular-nums">{s.visits}</td>
                      <td className="py-2 text-right tabular-nums">{s.orders_confirmed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

const TONE: Record<Task["tone"], string> = {
  danger: "bg-danger-soft text-danger",
  warn: "bg-warn-soft text-warn",
  rent: "bg-rent-soft text-rent",
  plain: "bg-fog text-zinc-700",
};

const LISTING_STATUS: Record<string, [string, string]> = {
  draft: ["Draft", "Brouillon"], pending_review: ["Being checked", "En vérification"], published: ["Live", "En ligne"],
  paused: ["Paused", "En pause"], rejected: ["Needs changes", "À corriger"], archived: ["Archived", "Archivé"],
};

function Stat({ href, label, value, note, tone, star }: { href: string; label: string; value: string; note: React.ReactNode; tone?: "danger"; star?: boolean }) {
  return (
    <Link href={href} className="lift flex flex-col gap-1 rounded-2xl border border-line bg-white p-4 sm:p-5">
      <span className="text-sm text-zinc-600">{label}</span>
      <span className={`flex items-center gap-1.5 text-2xl font-semibold tracking-tight tabular-nums sm:text-[28px] ${tone === "danger" ? "text-danger" : "text-ink"}`}>
        {value}{star ? <Icon name="reviews" className="h-5 w-5 fill-current text-ink" /> : null}
      </span>
      <span className="text-xs text-zinc-500 sm:text-sm">{note}</span>
    </Link>
  );
}

function Trend({ now, before, fr }: { now: number; before: number; fr: boolean }) {
  if (before === 0) return <>{fr ? "Rien le mois dernier" : "Nothing last month"}</>;
  const pct = Math.round(((now - before) / before) * 100);
  const up = pct >= 0;
  return (
    <span className={`inline-flex items-center gap-1 ${up ? "text-kelp" : "text-zinc-600"}`}>
      <Icon name={up ? "arrowUp" : "arrowDown"} className="h-3.5 w-3.5" />
      {fr ? `${Math.abs(pct)} % vs mois dernier` : `${Math.abs(pct)}% vs last month`}
    </span>
  );
}

function DayChip({ date, locale }: { date: string; locale: Locale }) {
  const d = new Date(`${date}T12:00:00Z`);
  const wd = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short" }).format(d);
  return (
    <div className="flex flex-col items-center justify-center rounded-xl bg-fog py-2 text-center">
      <span className="text-xs text-zinc-500 first-letter:uppercase">{wd.replace(".", "")}</span>
      <span className="text-xl font-semibold tabular-nums text-ink">{d.getUTCDate()}</span>
    </div>
  );
}

/** One series: monthly amount paid out. Bars grow from the baseline; hover or focus shows the value. */
function EarningsChart({ months, values, locale, current }: { months: string[]; values: number[]; locale: Locale; current: string }) {
  const max = Math.max(...values, 0);
  const label = (m: string, long = false) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: long ? "long" : "short", year: long ? "numeric" : undefined }).format(new Date(`${m}-15T12:00:00Z`));
  const total = values.reduce((a, b) => a + b, 0);
  const fr = locale === "fr-CA";
  return (
    <div>
      <p className="mb-4 text-sm text-zinc-600">
        {fr ? "Total : " : "Total: "}<strong className="font-semibold text-ink tabular-nums">{formatCad(total, locale)}</strong>
        {total === 0 ? (fr ? ". Vos versements apparaîtront ici après vos premières commandes." : ". Your payouts will show here after your first orders.") : null}
      </p>
      <div className="relative">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-40 border-t border-dashed border-line" />
        <ol className="relative grid h-40 grid-cols-6 items-end gap-2 border-b border-line-strong sm:gap-4">
          {months.map((m, i) => {
            const h = max > 0 ? Math.max((values[i] / max) * 100, values[i] > 0 ? 3 : 0) : 0;
            return (
              <li key={m} className="group relative flex h-full items-end justify-center" tabIndex={0} aria-label={`${label(m, true)}: ${formatCad(values[i], locale)}`}>
                <span className="pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-lg bg-ink px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block group-focus:block">
                  {formatCad(values[i], locale)}
                </span>
                <span className={`block w-full max-w-12 rounded-t-[4px] ${m === current ? "bg-rent" : "bg-rent/45"}`} style={{ height: `${h}%` }} />
              </li>
            );
          })}
        </ol>
        <ol aria-hidden="true" className="mt-2 grid grid-cols-6 gap-2 text-center text-xs text-zinc-500 sm:gap-4">
          {months.map((m) => <li key={m} className={m === current ? "font-semibold text-ink" : ""}>{label(m).replace(".", "")}</li>)}
        </ol>
        {max > 0 ? <p className="sr-only">{months.map((m, i) => `${label(m, true)} ${formatCad(values[i], locale)}`).join(", ")}</p> : null}
      </div>
    </div>
  );
}

export default function SellPage(props: { searchParams: SP }) {
  return (
    <main className="w-full max-w-6xl">
      <Suspense fallback={<LoadingText en="Loading your store…" fr="Chargement de votre boutique…" />}>
        <Overview searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

/** Open "looking for" requests in this store's categories that it hasn't answered yet. */
async function StoreRequests({ orgId, fr }: { orgId: string; fr: boolean }) {
  const items = await requestsForStore(orgId, 4);
  if (!items.length) return null;
  return (
    <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{fr ? "Des gens cherchent ce que vous avez peut-être" : "People are looking for things you may have"}</h2>
        <Link href="/requests" className="text-sm font-semibold text-rent hover:underline">{fr ? "Toutes les demandes" : "All requests"}</Link>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map((r) => (
          <li key={r.id}>
            <Link href={`/requests/${r.id}`} className="press flex items-center justify-between gap-3 rounded-xl bg-fog px-3 py-2">
              <span className="font-medium">{r.title}</span><span className="text-sm text-zinc-500">{r.city}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
