import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { getCurrentUser } from "@/lib/auth";

async function AuthLinks() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) {
    return (
      <div className="flex items-center gap-4 text-sm">
        <Link href="/sign-in" className="text-zinc-700 hover:text-zinc-900">Sign in</Link>
        <Link href="/sell/onboarding" className="rounded-lg bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800">Become a vendor</Link>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-4 text-sm">
      <Link href="/sell" className="text-zinc-700 hover:text-zinc-900">Your store</Link>
      <Link href="/account" className="text-zinc-700 hover:text-zinc-900">Account</Link>
      <form action={signOut}><button type="submit" className="text-zinc-500 hover:text-zinc-900">Sign out</button></form>
    </div>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b border-zinc-200">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="font-semibold text-zinc-900">Rental Marketplace</Link>
          <Link href="/browse" className="text-sm text-zinc-700 hover:text-zinc-900">Browse</Link>
        </div>
        <Suspense fallback={<div className="h-8" />}>
          <AuthLinks />
        </Suspense>
      </div>
    </header>
  );
}
