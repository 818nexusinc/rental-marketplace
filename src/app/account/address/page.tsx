import Link from "next/link";
import { Suspense } from "react";
import { requireUser, safeNext } from "@/lib/auth";
import { getMyHomeAddress } from "@/modules/trust/address";
import { AddressForm } from "./address-form";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Home address", "Adresse du domicile");

type SP = Promise<{ next?: string }>;

async function Address({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/account/address");
  const { next: rawNext } = await searchParams;
  const next = safeNext(rawNext, "");
  const fr = user.locale === "fr-CA";
  const saved = await getMyHomeAddress();
  const t = (en: string, frText: string) => (fr ? frText : en);
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-zinc-500"><Link href={`/account/verify${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="underline">{t("Verify to rent", "Vérification pour louer")}</Link></p>
      <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Your home address", "Votre adresse domiciliaire")}</h1>
      <p className="text-zinc-700">{t(
        "Renters give the address where they live. It stays private: stores and other customers never see it, only that you have one on file. Our team can see it if there's a problem with a rental.",
        "Les locataires indiquent l'adresse où ils habitent. Elle reste privée : les boutiques et les autres clients ne la voient jamais, seulement qu'elle est au dossier. Notre équipe peut la consulter en cas de problème avec une location.")}</p>
      <AddressForm fr={fr} next={next} initial={{
        line1: saved?.line1 ?? "", line2: saved?.line2 ?? "", city: saved?.city ?? "", province: saved?.province ?? "NB", postalCode: saved?.postal_code ?? "",
      }} />
      <p className="text-xs text-zinc-500">{t(
        "Giving a false address breaks the terms and can close your account. A delivery address is entered separately at checkout.",
        "Une fausse adresse enfreint les conditions et peut entraîner la fermeture du compte. L'adresse de livraison se saisit à part, au paiement.")}</p>
    </div>
  );
}

export default function AddressPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Address searchParams={props.searchParams} /></Suspense>
    </main>
  );
}
