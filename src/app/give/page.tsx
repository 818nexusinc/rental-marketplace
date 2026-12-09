import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { getMyHomeAddress } from "@/modules/trust/address";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";
import { GiveForm } from "./give-form";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Give something away", "Donner un article");

/** Giving without opening a store: people with a store go straight to "Add an item". */
async function Give() {
  const user = await requireUser("/give");
  const stores = (await listMyOrganizations(user.id)).filter((s) => canManageListings(s.role));
  if (stores.length) redirect(`/sell/listings/new?store=${stores[0].id}&give=1`);
  const home = await getMyHomeAddress();
  const t = translator(user.locale);
  return (
    <>
      <header className="relative flex flex-col gap-3 overflow-hidden rounded-[28px] border-2 border-ink bg-give p-6 shadow-ink sm:p-8">
        <span aria-hidden="true" className="hand absolute right-5 top-4 rotate-6 text-lg text-ink">{t("free, always", "toujours gratuit")}</span>
        <h1 className="max-w-[14ch] text-3xl font-extrabold leading-tight text-ink sm:text-4xl">{t("Give something away", "Donnez un article")}</h1>
        <p className="text-lg text-ink">
          {t("Decluttering? Give it a second life. No store, no fees, no payment: people claim it for free and pick it up from you.",
            "Vous désencombrez? Donnez-lui une seconde vie. Pas de boutique, pas de frais, pas de paiement : les gens le réclament gratuitement et viennent le chercher chez vous.")}
        </p>
        <p className="text-ink">
          {t("We set up a simple giving page for you. Want to rent or sell too? ", "Nous vous créons une page de dons toute simple. Vous voulez aussi louer ou vendre? ")}
          <Link href="/sell/onboarding" className="font-bold text-ink underline underline-offset-4">{t("Open a store instead", "Ouvrez plutôt une boutique")}</Link>.
        </p>
      </header>
      <div className="rounded-[28px] border-2 border-ink bg-white p-6 sm:p-8"><GiveForm fr={user.locale === "fr-CA"} defaults={{
        displayName: user.displayName.split(/\s+/)[0] ?? "", line1: home?.line1 ?? "", line2: home?.line2 ?? "", city: home?.city ?? "", postalCode: home?.postal_code ?? "",
      }} /></div>
    </>
  );
}

export default function GivePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Give /></Suspense>
    </main>
  );
}
