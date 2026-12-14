"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FB_IMPORT_KEY, readCollected } from "@/modules/listings/facebook-collector";

/** Where the "Pluvo: import from Facebook" bookmark lands. The listings arrive in the #fragment
 * (never sent to a server), are kept on this device for the importer, then the address is cleaned. */
export function Receiver({ fr }: { fr: boolean }) {
  const router = useRouter();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    let items: ReturnType<typeof readCollected> = [];
    try { items = readCollected(JSON.parse(decodeURIComponent(hash))); } catch { /* nothing usable */ }
    history.replaceState(null, "", window.location.pathname); // the listings don't stay in the address or history
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the address once on arrival
    setCount(items.length);
    if (!items.length) return;
    try { localStorage.setItem(FB_IMPORT_KEY, JSON.stringify({ at: Date.now(), items })); } catch { /* private mode: the importer explains */ }
    router.replace("/sell/import?from=facebook");
  }, [router]);
  const t = (en: string, f: string) => (fr ? f : en);
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-[#1877F2] text-white">
        <svg viewBox="0 0 24 24" className="size-8" fill="currentColor"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3Z" /></svg>
      </span>
      {count === null || count > 0 ? (
        <>
          <h1 className="text-2xl font-bold">{count ? t(`Bringing ${count} listing${count > 1 ? "s" : ""} from Facebook…`, `Arrivée de ${count} annonce${count > 1 ? "s" : ""} de Facebook…`) : t("Bringing your Facebook listings…", "Arrivée de vos annonces Facebook…")}</h1>
          <p className="text-zinc-600">{t("One moment: we're opening them as drafts for you to check.", "Un instant : nous les ouvrons en brouillon pour que vous les vérifiiez.")}</p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-bold">{t("No listings came through", "Aucune annonce reçue")}</h1>
          <p className="max-w-md text-zinc-600">{t("Open Your listings on Facebook Marketplace and click the Pluvo bookmark there, or use screenshots instead.", "Ouvrez Vos annonces sur Facebook Marketplace et cliquez sur le favori Pluvo, ou utilisez plutôt des captures d'écran.")}</p>
          <Link href="/sell/import" className="rounded-full bg-ink px-5 py-2.5 font-semibold text-white">{t("Go to Import from Facebook", "Aller à Importer de Facebook")}</Link>
        </>
      )}
    </div>
  );
}
