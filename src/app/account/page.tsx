import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { badgeLabels } from "@/modules/sharing/format";
import { verificationLevel, type VerificationKind } from "@/modules/trust/levels";
import { listMyOrganizations } from "@/modules/vendors/service";
import { modeFromEnv } from "@/modules/integrations/registry";
import { verifiedKindsForCheckout } from "@/modules/trust/identity";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Your account", "Votre compte");

const LEVEL_NAMES = ["Guest", "Registered", "Contact verified", "Identity verified", "Business verified", "Category approved"];
const LEVEL_NAMES_FR = ["Invité", "Inscrit", "Coordonnées vérifiées", "Identité vérifiée", "Entreprise vérifiée", "Catégorie approuvée"];
const ROLE_FR: Record<string, string> = {
  owner: "propriétaire", manager: "gestionnaire", staff: "employé", warehouse: "entrepôt", delivery: "livraison", finance: "finances",
};

async function AccountView({ searchParams }: { searchParams: Promise<{ phone?: string }> }) {
  const { phone } = await searchParams;
  const user = await requireUser("/account");
  const supabase = await createSupabaseServerClient();
  const { data: badges } = await supabase.from("trust_badges").select("kind").eq("profile_id", user.id);
  const kinds = new Set((badges ?? []).map((b) => b.kind as VerificationKind));
  const level = verificationLevel({ registered: true, termsAccepted: Boolean(user.termsAcceptedVersion), verified: kinds });
  const orgs = await listMyOrganizations(user.id);
  // Public badges never include test-mode checks. In test mode, also show what checkout sees.
  const testMode = modeFromEnv(process.env.STRIPE_IDENTITY_MODE) === "sandbox";
  const checkoutKinds = testMode ? new Set(await verifiedKindsForCheckout(user.id, true) as VerificationKind[]) : kinds;
  const testLevel = verificationLevel({ registered: true, termsAccepted: Boolean(user.termsAcceptedVersion), verified: checkoutKinds });
  const readyToRent = checkoutKinds.has("phone") && checkoutKinds.has("address");
  const fr = user.locale === "fr-CA";
  const levelName = (n: number) => (fr ? LEVEL_NAMES_FR[n] : LEVEL_NAMES[n]);

  return (
    <div className="flex flex-col gap-8">
      {phone === "verified" ? <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">{fr ? "Votre téléphone est vérifié." : "Your phone is verified."}</p> : null}
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{fr ? "Bonjour" : "Hi"} {user.displayName}</h1>
        <p className="text-zinc-600">{user.email}</p>
      </header>

      <section aria-labelledby="trust" className="rounded-xl border border-zinc-200 p-5">
        <h2 id="trust" className="font-semibold text-zinc-900">Trust Passport</h2>
        <p className="mt-1 text-sm text-zinc-600">{fr ? "Niveau" : "Level"} {level} : {levelName(level)}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {badgeLabels([...kinds], user.locale).map((b) => (
            <li key={b} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">{b}</li>
          ))}
          {kinds.size === 0 ? <li className="text-sm text-zinc-500">{fr ? "Aucune vérification pour l'instant." : "No verifications yet."}</li> : null}
        </ul>
        {!user.emailConfirmed ? <p className="mt-3 text-sm text-amber-800">{fr ? "Confirmez votre courriel avec le lien envoyé pour atteindre le niveau 1." : "Confirm your email from the link we sent you to reach level 1."}</p> : null}
        {!kinds.has("phone") ? (
          <Link href="/account/phone" className="mt-3 inline-block text-sm font-medium text-emerald-800 underline">{fr ? "Vérifier votre téléphone" : "Verify your phone"}</Link>
        ) : null}
        {testMode && testLevel !== level ? (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{fr
            ? `Mode test : avec les vérifications de test, vous êtes au niveau ${testLevel} (${levelName(testLevel)}). Elles ne sont jamais affichées publiquement.`
            : `Test mode: with test checks you are level ${testLevel} (${levelName(testLevel)}). Test checks never show publicly.`}</p>
        ) : null}
        {readyToRent ? null : (
          <p className="mt-3 text-sm"><Link href="/account/verify" className="font-medium text-emerald-800 underline">{fr ? "Se vérifier pour louer" : "Verify to rent"}</Link> <span className="text-zinc-500">{fr ? "(téléphone et adresse du domicile, une seule fois; pièce d'identité avec photo seulement pour les articles de plus de 500 $)" : "(phone and home address, once; photo ID only for items over $500)"}</span></p>
        )}
      </section>

      <p className="text-sm"><Link href="/account/passport" className="text-emerald-800 underline">{fr ? "Votre passeport de confiance" : "Your Trust Passport"}</Link> <span className="text-zinc-500">{fr ? "(ce que voient les boutiques, leurs notes à votre sujet)" : "(what stores see, their ratings of you)"}</span></p>
      <p className="text-sm"><Link href="/account/privacy" className="text-emerald-800 underline">{fr ? "Vos données et votre vie privée" : "Your data and privacy"}</Link> <span className="text-zinc-500">{fr ? "(télécharger vos données, fermer votre compte)" : "(download your data, close your account)"}</span></p>

      <section aria-labelledby="selling" className="rounded-xl border border-zinc-200 p-5">
        <h2 id="selling" className="font-semibold text-zinc-900">{fr ? "Vendre et louer vos articles" : "Selling and renting out"}</h2>
        {orgs.length ? (
          <ul className="mt-3 flex flex-col gap-2">
            {orgs.map((o) => (
              <li key={o.id}><Link className="font-medium text-emerald-800 underline" href={`/sell?store=${o.id}`}>{o.display_name}</Link> <span className="text-sm text-zinc-500">({fr ? ROLE_FR[o.role] ?? o.role : o.role})</span></li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-zinc-600">{fr ? "Vous avez des choses à louer ou à vendre au Nouveau-Brunswick?" : "Have things to rent out or sell in New Brunswick?"}</p>
        )}
        <Link href="/sell/onboarding" className="mt-4 inline-block rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">
          {orgs.length ? (fr ? "Ouvrir une autre boutique" : "Open another store") : fr ? "Devenir vendeur" : "Become a vendor"}
        </Link>
      </section>
    </div>
  );
}

export default function AccountPage(props: { searchParams: Promise<{ phone?: string }> }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}>
        <AccountView searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
