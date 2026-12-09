import Link from "next/link";
import { Suspense } from "react";
import { BuoyBands, BuoyMark } from "@/components/buoy-mark";
import { requestLocale } from "@/lib/locale";

const link = "rounded-md font-semibold text-ink underline-offset-4 hover:underline";

function FooterBody({ fr }: { fr: boolean }) {
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 sm:grid-cols-[1.4fr_1fr_1fr] sm:px-6">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <BuoyMark />
          <span className="font-display text-lg font-bold">{fr ? "Marché de location" : "Rental Marketplace"}</span>
        </div>
        <p className="max-w-sm text-zinc-600">
          {fr
            ? "Louez, achetez et donnez auprès de personnes et d'entreprises vérifiées du Nouveau-Brunswick."
            : "Rent, buy and give away with verified people and businesses across New Brunswick."}
        </p>
      </div>
      <nav aria-label={fr ? "Magasiner" : "Shop"} className="flex flex-col gap-2">
        <Link href={`/browse?mode=rent${fr ? "&lang=fr" : ""}`} className={link}>{fr ? "Louer" : "Rent"}</Link>
        <Link href={`/browse?mode=buy${fr ? "&lang=fr" : ""}`} className={link}>{fr ? "Acheter" : "Buy"}</Link>
        <Link href={`/browse?mode=free${fr ? "&lang=fr" : ""}`} className={link}>{fr ? "Articles gratuits" : "Free items"}</Link>
        <Link href="/give" className={link}>{fr ? "Donner un article" : "Give something away"}</Link>
      </nav>
      <nav aria-label={fr ? "Vendre" : "Sell"} className="flex flex-col gap-2">
        <Link href="/sell/onboarding" className={link}>{fr ? "Ouvrir votre boutique" : "Open your store"}</Link>
        <Link href="/sell" className={link}>{fr ? "Gérer votre boutique" : "Manage your store"}</Link>
        <Link href="/account" className={link}>{fr ? "Votre compte" : "Your account"}</Link>
      </nav>
      <p className="text-sm text-zinc-600 sm:col-span-3">
        {fr
          ? "Fait au Nouveau-Brunswick. Prix en dollars canadiens; la TVH est ajoutée au paiement."
          : "Made in New Brunswick. Prices in Canadian dollars; HST is added at checkout."}
      </p>
    </div>
  );
}

async function LocalizedFooter() {
  const locale = await requestLocale();
  return <FooterBody fr={locale === "fr-CA"} />;
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t-2 border-ink bg-white">
      <BuoyBands />
      <Suspense fallback={<FooterBody fr={false} />}>
        <LocalizedFooter />
      </Suspense>
    </footer>
  );
}
