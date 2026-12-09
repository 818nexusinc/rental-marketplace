import Link from "next/link";
import { myConversations } from "@/modules/messages/messages";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SharePanel } from "@/components/share-panel";
import { requireUser } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { getShareStats, listMyOrganizations } from "@/modules/vendors/service";
import { locateStore } from "@/modules/geo/stores";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Your store", "Votre boutique");

const CHANNEL_NAMES: Record<string, string> = {
  facebook: "Facebook", instagram: "Instagram", whatsapp: "WhatsApp", x: "X", linkedin: "LinkedIn", pinterest: "Pinterest",
  tiktok: "TikTok", email: "Email", sms: "Text message", copy_link: "Copied link", native: "Phone share", qr: "QR code", other: "Other",
};
const CHANNEL_NAMES_FR: Record<string, string> = {
  email: "Courriel", sms: "Texto", copy_link: "Lien copié", native: "Partage du téléphone", qr: "Code QR", other: "Autre",
};

type SP = Promise<{ store?: string; welcome?: string }>;

async function Dashboard({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell");
  const orgs = await listMyOrganizations(user.id);
  if (orgs.length === 0) redirect("/sell/onboarding");
  const { store: storeId, welcome } = await searchParams;
  const org = orgs.find((o) => o.id === storeId) ?? orgs[0];
  const [stats, located, conversations] = await Promise.all([getShareStats(org.id), locateStore(org.id), myConversations(org.id)]);
  const unreadMessages = conversations.reduce((n, c) => n + c.unread, 0);
  const baseUrl = siteUrl();
  const fr = user.locale === "fr-CA";
  const t = translator(user.locale);
  const storeUrl = org.handle ? `${baseUrl.replace(/\/$/, "")}/v/${org.handle}` : null;

  return (
    <div className="flex flex-col gap-8">
      {welcome ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">
          {t("Your store is live. Share your link below so your followers can find you.", "Votre boutique est en ligne. Partagez votre lien ci-dessous pour que vos abonnés vous trouvent.")}
        </p>
      ) : null}

      {located === "check_address" || located === "not_found" ? (
        <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t("We couldn't match your pick-up address exactly on the map, so “near me” searches may place your store roughly. Check the street and postal code; contact us if they're right.",
            "Nous n'avons pas pu situer exactement votre adresse de cueillette sur la carte; les recherches « près de moi » pourraient placer votre boutique approximativement. Vérifiez la rue et le code postal, et écrivez-nous s'ils sont exacts.")}
        </p>
      ) : null}

      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{org.display_name}</h1>
        {storeUrl ? <a href={storeUrl} className="text-emerald-800 underline">{storeUrl.replace(/^https?:\/\//, "")}</a> : null}
        {orgs.length > 1 ? (
          <nav aria-label={t("Your stores", "Vos boutiques")} className="mt-2 flex gap-3 text-sm">
            {orgs.map((o) => <Link key={o.id} href={`/sell?store=${o.id}`} className={o.id === org.id ? "font-semibold" : "text-zinc-600 underline"}>{o.display_name}</Link>)}
          </nav>
        ) : null}
      </header>

      {org.handle ? (
        <div className="rounded-xl border border-zinc-200 p-5">
          <SharePanel baseUrl={baseUrl} target={{ kind: "storefront", handle: org.handle }} text={fr ? `Découvrez ${org.display_name}` : `Check out ${org.display_name}`} imagePath={`/v/${org.handle}/opengraph-image`} locale={user.locale} />
        </div>
      ) : null}

      <section aria-labelledby="reach" className="flex flex-col gap-3">
        <h2 id="reach" className="text-xl font-semibold text-zinc-900">{t("Where your visitors come from", "D'où viennent vos visiteurs")}</h2>
        {stats.length === 0 ? (
          <p className="text-zinc-600">{t("No visits from shared links yet. Each platform gets its own link, so you'll see here which one brings people in.", "Aucune visite par vos liens partagés pour l'instant. Chaque plateforme a son propre lien : vous verrez ici laquelle vous amène du monde.")}</p>
        ) : (
          <table className="w-full max-w-xl text-left text-sm">
            <thead><tr className="border-b border-zinc-200 text-zinc-500"><th className="py-2">{t("Platform", "Plateforme")}</th><th className="py-2 text-right">{t("Shares", "Partages")}</th><th className="py-2 text-right">{t("Visits", "Visites")}</th><th className="py-2 text-right">{t("Orders", "Commandes")}</th></tr></thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.channel} className="border-b border-zinc-100">
                  <td className="py-2">{(fr ? CHANNEL_NAMES_FR[s.channel] : undefined) ?? CHANNEL_NAMES[s.channel] ?? s.channel}</td>
                  <td className="py-2 text-right tabular-nums">{s.shares}</td>
                  <td className="py-2 text-right tabular-nums">{s.visits}</td>
                  <td className="py-2 text-right tabular-nums">{s.orders_confirmed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="next" className="rounded-xl border border-zinc-200 p-5">
        <h2 id="next" className="font-semibold text-zinc-900">{t("Next steps", "Prochaines étapes")}</h2>
        <ul className="mt-2 list-disc pl-5 text-sm text-zinc-700">
          <li><Link href={`/sell/orders?store=${org.id}`} className="text-emerald-800 underline">{t("Orders", "Commandes")}</Link>{t(": hand over rentals and sales, record returns.", " : remettez les locations et les ventes, enregistrez les retours.")}</li>
          <li><Link href={`/sell/messages?store=${org.id}`} className="text-emerald-800 underline">{t("Messages", "Messages")}</Link>{unreadMessages ? (fr ? ` (${unreadMessages} nouveaux)` : ` (${unreadMessages} new)`) : ""}{t(": talk to customers about pick-up and delivery.", " : discutez de la cueillette et de la livraison avec vos clients.")}</li>
          <li><Link href={`/sell/listings?store=${org.id}`} className="text-emerald-800 underline">{t("Add and manage your items", "Ajoutez et gérez vos articles")}</Link>{t(". Each one gets its own link to share.", ". Chacun a son propre lien à partager.")}</li>
          <li><Link href={`/sell/reviews?store=${org.id}`} className="text-emerald-800 underline">{t("Reviews", "Avis")}</Link>{t(": read and reply to what customers say.", " : lisez ce que disent vos clients et répondez-leur.")}</li>
          <li><Link href={`/sell/delivery?store=${org.id}`} className="text-emerald-800 underline">{t("Delivery", "Livraison")}</Link>{t(": deliver orders yourself for a fee you set.", " : livrez vous-même les commandes, au prix que vous fixez.")}</li>
          <li><Link href={`/sell/insurance?store=${org.id}`} className="text-emerald-800 underline">{t("Insurance certificate", "Certificat d'assurance")}</Link>{t(": upload it to show a verified insurance badge.", " : téléversez-le pour afficher un badge d'assurance vérifiée.")}</li>
          <li><Link href={`/sell/payouts?store=${org.id}`} className="text-emerald-800 underline">{org.payouts_enabled ? t("Payouts are set up", "Les versements sont configurés") : t("Set up payouts", "Configurer les versements")}</Link>{org.payouts_enabled ? "." : t(" before your first paid order.", " avant votre première commande payée.")}</li>
        </ul>
      </section>
    </div>
  );
}

export default function SellPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}>
        <Dashboard searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
