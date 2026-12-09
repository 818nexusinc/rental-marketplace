import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { serverEnv } from "@/lib/env";
import { PhoneForm } from "./phone-form";

export const metadata = { title: "Verify your phone" };

async function PhoneVerification() {
  await requireUser("/account/phone");
  const mode = serverEnv().PHONE_VERIFICATION_MODE;
  if (mode === "disabled") {
    return (
      <p className="rounded-lg bg-zinc-50 px-4 py-3 text-zinc-700">
        Phone checks are switching on soon. You&apos;ll be able to verify your number here before checkout opens.
      </p>
    );
  }
  return <PhoneForm testMode={mode === "sandbox"} />;
}

export default function PhonePage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href="/account" className="underline">Your account</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Verify your phone</h1>
        <p className="text-zinc-600">
          A verified phone is part of Trust Passport level 2, which renting needs. We only show others that your phone is verified, never the number.
        </p>
      </header>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <PhoneVerification />
      </Suspense>
    </main>
  );
}
