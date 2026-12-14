import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { Receiver } from "./receiver";

export const metadata: Metadata = { title: "Importing from Facebook", robots: { index: false, follow: false } };

async function Body() {
  const fr = (await cookies()).get("lang")?.value === "fr";
  return <Receiver fr={fr} />;
}

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 items-center justify-center px-6 py-24">
      <Suspense fallback={null}><Body /></Suspense>
    </main>
  );
}
