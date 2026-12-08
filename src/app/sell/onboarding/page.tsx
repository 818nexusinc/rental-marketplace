import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { serverEnv } from "@/lib/env";
import { OnboardingForm } from "./onboarding-form";

export const metadata = { title: "Become a vendor" };

async function Gate() {
  await requireUser("/sell/onboarding");
  return <OnboardingForm siteUrl={serverEnv().NEXT_PUBLIC_SITE_URL} />;
}

export default function OnboardingPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Open your store</h1>
        <p className="text-zinc-600">Takes about two minutes. You get a store link to share on social media right away. Payouts are set up before your first paid order.</p>
      </header>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <Gate />
      </Suspense>
    </main>
  );
}
