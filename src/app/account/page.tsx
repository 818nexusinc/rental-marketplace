import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { badgeLabels } from "@/modules/sharing/format";
import { verificationLevel, type VerificationKind } from "@/modules/trust/levels";
import { listMyOrganizations } from "@/modules/vendors/service";
import { modeFromEnv } from "@/modules/integrations/registry";
import { verifiedKindsForCheckout } from "@/modules/trust/identity";

export const metadata = { title: "Your account" };

const LEVEL_NAMES = ["Guest", "Registered", "Contact verified", "Identity verified", "Business verified", "Category approved"];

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

  return (
    <div className="flex flex-col gap-8">
      {phone === "verified" ? <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">Your phone is verified.</p> : null}
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Hi {user.displayName}</h1>
        <p className="text-zinc-600">{user.email}</p>
      </header>

      <section aria-labelledby="trust" className="rounded-xl border border-zinc-200 p-5">
        <h2 id="trust" className="font-semibold text-zinc-900">Trust Passport</h2>
        <p className="mt-1 text-sm text-zinc-600">Level {level}: {LEVEL_NAMES[level]}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {badgeLabels([...kinds], user.locale).map((b) => (
            <li key={b} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">{b}</li>
          ))}
          {kinds.size === 0 ? <li className="text-sm text-zinc-500">No verifications yet.</li> : null}
        </ul>
        {!user.emailConfirmed ? <p className="mt-3 text-sm text-amber-800">Confirm your email from the link we sent you to reach level 1.</p> : null}
        {!kinds.has("phone") ? (
          <Link href="/account/phone" className="mt-3 inline-block text-sm font-medium text-emerald-800 underline">Verify your phone</Link>
        ) : null}
        {testMode && testLevel !== level ? (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Test mode: with test checks you are level {testLevel} ({LEVEL_NAMES[testLevel]}). Test checks never show publicly.</p>
        ) : null}
        {readyToRent ? null : (
          <p className="mt-3 text-sm"><Link href="/account/verify" className="font-medium text-emerald-800 underline">Verify to rent</Link> <span className="text-zinc-500">(phone and home address, once; photo ID only for items over $500)</span></p>
        )}
      </section>

      <p className="text-sm"><Link href="/account/privacy" className="text-emerald-800 underline">Your data and privacy</Link> <span className="text-zinc-500">(download your data, close your account)</span></p>

      <section aria-labelledby="selling" className="rounded-xl border border-zinc-200 p-5">
        <h2 id="selling" className="font-semibold text-zinc-900">Selling and renting out</h2>
        {orgs.length ? (
          <ul className="mt-3 flex flex-col gap-2">
            {orgs.map((o) => (
              <li key={o.id}><Link className="font-medium text-emerald-800 underline" href={`/sell?store=${o.id}`}>{o.display_name}</Link> <span className="text-sm text-zinc-500">({o.role})</span></li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-zinc-600">Have things to rent out or sell in New Brunswick?</p>
        )}
        <Link href="/sell/onboarding" className="mt-4 inline-block rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">
          {orgs.length ? "Open another store" : "Become a vendor"}
        </Link>
      </section>
    </div>
  );
}

export default function AccountPage(props: { searchParams: Promise<{ phone?: string }> }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading your account…</p>}>
        <AccountView searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
