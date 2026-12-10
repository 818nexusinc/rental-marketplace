"use client";

import { useEffect } from "react";

/** Error screen for dashboard pages: says what happened and offers a retry, inside the menu frame. */
export function DashboardPageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  const fr = typeof document !== "undefined" && document.documentElement.lang.startsWith("fr");
  return (
    <main className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold text-ink">{fr ? "Cette page n'a pas pu s'ouvrir" : "This page couldn't open"}</h1>
      <p className="text-zinc-700">{fr
        ? "Réessayez dans un instant. Si un avis « base de données pas à jour » est affiché plus haut, la page s'ouvrira une fois les mises à jour appliquées."
        : "Try again in a moment. If a “database is missing recent updates” notice shows above, the page will open once the updates are applied."}</p>
      {error.digest ? <p className="text-xs text-zinc-500">{fr ? "Référence" : "Reference"}: {error.digest}</p> : null}
      <button type="button" onClick={reset} className="self-start rounded-lg bg-ink px-4 py-2 font-semibold text-white">{fr ? "Réessayer" : "Try again"}</button>
    </main>
  );
}
