import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { translator } from "@/lib/i18n";
import { OnboardingForm } from "./onboarding-form";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Become a vendor", "Devenir vendeur");

async function Gate() {
  const user = await requireUser("/sell/onboarding");
  const t = translator(user.locale);
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Open your store", "Ouvrez votre boutique")}</h1>
        <p className="text-zinc-600">
          {t("Takes about two minutes. You get a store link to share on social media right away. Payouts are set up before your first paid order.",
            "Environ deux minutes. Vous obtenez tout de suite un lien de boutique à partager sur les réseaux sociaux. Les versements se configurent avant votre première commande payée.")}
        </p>
      </header>
      <OnboardingForm siteUrl={siteUrl()} fr={user.locale === "fr-CA"} />
    </>
  );
}

export default function OnboardingPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}>
        <Gate />
      </Suspense>
    </main>
  );
}
