import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { serverEnv } from "@/lib/env";
import { PhoneForm } from "./phone-form";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Verify your phone", "Vérifier votre téléphone");

async function PhoneVerification() {
  const user = await requireUser("/account/phone");
  const fr = user.locale === "fr-CA";
  const mode = serverEnv().PHONE_VERIFICATION_MODE;
  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href="/account" className="underline">{fr ? "Votre compte" : "Your account"}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{fr ? "Vérifier votre téléphone" : "Verify your phone"}</h1>
        <p className="text-zinc-600">
          {fr
            ? "Un téléphone vérifié fait partie du niveau 2 du Passeport confiance, nécessaire pour louer. Nous montrons seulement que votre téléphone est vérifié, jamais le numéro."
            : "A verified phone is part of Trust Passport level 2, which renting needs. We only show others that your phone is verified, never the number."}
        </p>
      </header>
      {mode === "disabled" ? (
        <p className="rounded-lg bg-zinc-50 px-4 py-3 text-zinc-700">
          {fr
            ? "La vérification par téléphone sera activée bientôt. Vous pourrez vérifier votre numéro ici avant l'ouverture des paiements."
            : "Phone checks are switching on soon. You'll be able to verify your number here before checkout opens."}
        </p>
      ) : (
        <PhoneForm testMode={mode === "sandbox"} fr={fr} />
      )}
    </>
  );
}

export default function PhonePage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}>
        <PhoneVerification />
      </Suspense>
    </main>
  );
}
