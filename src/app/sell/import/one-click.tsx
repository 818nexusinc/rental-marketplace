"use client";

import { useEffect, useRef, useState } from "react";
import { bookmarkletHref, COLLECTOR_VERSION } from "@/modules/listings/facebook-collector";

const FB_LISTINGS = "https://www.facebook.com/marketplace/you/selling";

/**
 * "Bring all your Facebook listings in one click": the seller drags the Pluvo button to their
 * bookmarks bar once, opens Your listings on Facebook, and clicks it. The href is set after load
 * (React won't render javascript: links, and the address must point at this very site).
 */
export function OneClickImport({ fr }: { fr: boolean }) {
  const t = (en: string, f: string) => (fr ? f : en);
  const link = useRef<HTMLAnchorElement>(null);
  const [nudge, setNudge] = useState(false);
  useEffect(() => { link.current?.setAttribute("href", bookmarkletHref(window.location.origin)); }, []);

  const steps = [
    {
      title: t("Drag this button to your bookmarks bar", "Glissez ce bouton dans votre barre de favoris"),
      body: (
        <div className="flex flex-col items-start gap-2">
          <a ref={link} draggable title={t("Drag me to your bookmarks bar", "Glissez-moi dans votre barre de favoris")}
            onClick={(e) => { e.preventDefault(); setNudge(true); }}
            className="inline-flex cursor-grab items-center gap-2 rounded-full bg-[#1877F2] px-5 py-3 font-semibold text-white shadow-[0_8px_20px_-8px_rgb(24_119_242/0.8)] select-none active:cursor-grabbing">
            <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h8a1 1 0 0 1 1 1v13l-5-3-5 3V4a1 1 0 0 1 1-1Z" /></svg>
            {t(`Pluvo: import from Facebook (v${COLLECTOR_VERSION})`, `Pluvo : importer de Facebook (v${COLLECTOR_VERSION})`)}
          </a>
          <span className="rounded-lg bg-give-soft px-2.5 py-1 text-xs font-medium text-ink">{t("Updated: if you added this button before 14 December, delete the old bookmark and drag this one.", "Mis à jour : si vous avez ajouté ce bouton avant le 14 décembre, supprimez l'ancien favori et glissez celui-ci.")}</span>
          <span className={`text-xs ${nudge ? "font-semibold text-ink" : "text-zinc-600"}`}>
            {nudge ? t("Drag it (don't click it here) up to your bookmarks bar.", "Glissez-le (sans cliquer ici) vers votre barre de favoris.")
              : t("No bookmarks bar? Press Ctrl+Shift+B (Windows) or ⌘+Shift+B (Mac). You only do this once.", "Pas de barre de favoris? Appuyez sur Ctrl+Maj+B (Windows) ou ⌘+Maj+B (Mac). À faire une seule fois.")}
          </span>
        </div>
      ),
    },
    {
      title: t("Open your listings on Facebook", "Ouvrez vos annonces sur Facebook"),
      body: <a href={FB_LISTINGS} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-white px-4 py-2 text-sm font-semibold hover:border-ink">{t("Open Marketplace › Your listings", "Ouvrir Marketplace › Vos annonces")} ↗</a>,
    },
    {
      title: t("Click the Pluvo bookmark", "Cliquez sur le favori Pluvo"),
      body: <p className="text-sm text-zinc-700">{t("It reads each of your listings, then brings you back here with them all as drafts: descriptions, prices and photos included.", "Il lit chacune de vos annonces, puis vous ramène ici avec toutes vos annonces en brouillon : descriptions, prix et photos compris.")}</p>,
    },
  ];

  return (
    <section className="hidden flex-col gap-6 rounded-3xl bg-gradient-to-br from-[#1877F2]/10 via-white to-rent-soft/50 p-6 ring-1 ring-[#1877F2]/20 md:flex lg:p-8">
      <div className="flex flex-col gap-2">
        <span className="w-fit rounded-full bg-[#1877F2] px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">{t("Fastest · all at once", "Le plus rapide · tout d'un coup")}</span>
        <h2 className="text-2xl font-bold tracking-tight lg:text-3xl">{t("Bring every Facebook listing over in one click", "Apportez toutes vos annonces Facebook en un clic")}</h2>
        <p className="max-w-2xl text-zinc-700">{t("Descriptions, prices, condition and up to 10 photos per listing. Nothing to retype, and nothing goes live until you check it.", "Descriptions, prix, état et jusqu'à 10 photos par annonce. Rien à retaper, et rien n'est publié avant votre vérification.")}</p>
      </div>
      <ol className="grid gap-4 lg:grid-cols-3">
        {steps.map((s, n) => (
          <li key={n} className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-line">
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white">{n + 1}</span>
              <span className="font-semibold">{s.title}</span>
            </div>
            {s.body}
          </li>
        ))}
      </ol>
      <p className="text-xs text-zinc-600">{t("It runs in your own browser, signed in as you: we never ask for your Facebook password or connect to your account. Only your own listings are read, at a gentle pace (up to 60 per click). Your listings stay on Facebook too.", "Il fonctionne dans votre propre navigateur, connecté à votre compte : nous ne demandons jamais votre mot de passe Facebook et ne nous connectons pas à votre compte. Seules vos propres annonces sont lues, à un rythme modéré (jusqu'à 60 par clic). Vos annonces restent aussi sur Facebook.")}</p>
    </section>
  );
}
