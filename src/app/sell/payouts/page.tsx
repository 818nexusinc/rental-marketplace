import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonClass } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { modeFromEnv } from "@/modules/integrations/registry";
import { canManagePayouts, getActiveStore, type MyOrganization } from "@/modules/vendors/service";
import { startPayoutSetup } from "./actions";

export const metadata = { title: "Payouts" };

type SP = Promise<{ store?: string; returned?: string; error?: string }>;

const ERRORS: Record<string, string> = {
  owner: "Only the store's owner can set up payouts.",
  off: "Payouts aren't switched on yet. They open together with checkout.",
  failed: "We couldn't reach Stripe just now. Please try again in a minute.",
};

function statusText(store: MyOrganization): { title: string; body: string; action: string | null } {
  if (store.payouts_enabled) {
    return store.payout_details_due
      ? { title: "Payouts are on, but Stripe needs more details", body: "Add them soon so your payouts keep flowing.", action: "Update details" }
      : { title: "Payouts are set up", body: "Money from your orders is sent to your bank account after each rental ends or each sale is delivered.", action: "Update details" };
  }
  switch (store.payout_status) {
    case "not_started":
      return { title: "Set up payouts", body: "Stripe, our payment partner, asks for your name, address, date of birth and bank account. It takes about 5 minutes. You need this before your first paid order.", action: "Set up payouts" };
    case "rejected":
      return { title: "Stripe couldn't approve payouts for this store", body: "Contact us and we'll help you sort it out.", action: null };
    case "restricted":
      return { title: "Stripe needs more information", body: "Payouts are paused until you finish the missing details.", action: "Finish setup" };
    default:
      return store.payout_details_due
        ? { title: "Finish setting up payouts", body: "A few details are still missing.", action: "Finish setup" }
        : { title: "Stripe is checking your details", body: "This usually takes a few minutes. This page updates once Stripe is done.", action: "Review details" };
  }
}

async function Payouts({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/payouts");
  const { store: storeId, returned, error } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const mode = modeFromEnv(process.env.STRIPE_CONNECT_MODE);
  const isOwner = canManagePayouts(store.role);
  const text = statusText(store);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Payouts</h1>
      </header>

      {mode === "sandbox" ? (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Test mode: no real money moves. On Stripe&apos;s form, use test details such as phone code 000 000, bank transit 11000, institution 000 and account 000123456789.
        </p>
      ) : null}
      {error && ERRORS[error] ? <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-red-900">{ERRORS[error]}</p> : null}
      {returned && !store.payouts_enabled && store.payout_status === "pending" && !store.payout_details_due ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">Thanks. Stripe has your details.</p>
      ) : null}

      {mode === "disabled" ? (
        <section className="rounded-xl border border-zinc-200 p-5">
          <h2 className="font-semibold text-zinc-900">Payouts open with checkout</h2>
          <p className="mt-1 text-zinc-700">You can list and share items now. We&apos;ll let you know when you can set up payouts.</p>
        </section>
      ) : (
        <section className="flex flex-col items-start gap-3 rounded-xl border border-zinc-200 p-5">
          <h2 className="text-xl font-semibold text-zinc-900">{text.title}</h2>
          <p className="text-zinc-700">{text.body}</p>
          {text.action && isOwner ? (
            <form action={startPayoutSetup}>
              <input type="hidden" name="organizationId" value={store.id} />
              <button type="submit" className={buttonClass}>{text.action}</button>
            </form>
          ) : null}
          {text.action && !isOwner ? <p className="text-sm text-zinc-600">Only the store&apos;s owner can change payout details.</p> : null}
          <p className="text-xs text-zinc-500">Payments are processed by Stripe. Your bank details go straight to Stripe and are never stored by us.</p>
        </section>
      )}
    </div>
  );
}

export default function PayoutsPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading payouts…</p>}>
        <Payouts searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
