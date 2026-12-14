"use client";

import { useEffect, useRef, useState } from "react";
import { shareIntent, type ShareChannel, type ShareTarget } from "@/modules/sharing/links";

type Locale = "en-CA" | "fr-CA";
type Text = { en: string; fr: string };

/** Where people share most, first. Each opens the platform's own share screen in a new tab. */
const SEND: { channel: ShareChannel; label: Text; hint: Text; tone: string; glyph: string }[] = [
  { channel: "facebook", label: { en: "Facebook", fr: "Facebook" }, hint: { en: "Post or group", fr: "Publication ou groupe" }, tone: "bg-[#1877f2]", glyph: "f" },
  { channel: "whatsapp", label: { en: "WhatsApp", fr: "WhatsApp" }, hint: { en: "Chat or group", fr: "Discussion ou groupe" }, tone: "bg-[#128c4a]", glyph: "W" },
  { channel: "sms", label: { en: "Text message", fr: "Texto" }, hint: { en: "From your phone", fr: "Depuis votre téléphone" }, tone: "bg-kelp", glyph: "sms" },
  { channel: "email", label: { en: "Email", fr: "Courriel" }, hint: { en: "Opens your mail app", fr: "Ouvre votre messagerie" }, tone: "bg-zinc-700", glyph: "mail" },
  { channel: "x", label: { en: "X", fr: "X" }, hint: { en: "Post", fr: "Publication" }, tone: "bg-black", glyph: "X" },
  { channel: "linkedin", label: { en: "LinkedIn", fr: "LinkedIn" }, hint: { en: "For businesses", fr: "Pour les entreprises" }, tone: "bg-[#0a66c2]", glyph: "in" },
  { channel: "pinterest", label: { en: "Pinterest", fr: "Pinterest" }, hint: { en: "Save to a board", fr: "Épingler" }, tone: "bg-[#c8232c]", glyph: "P" },
];

function beacon(target: ShareTarget, channel: ShareChannel, locale: Locale) {
  const payload = JSON.stringify({ target, channel, locale });
  if (!navigator.sendBeacon?.("/api/share-events", new Blob([payload], { type: "application/json" }))) {
    void fetch("/api/share-events", { method: "POST", body: payload, headers: { "content-type": "application/json" }, keepalive: true });
  }
}

const Glyph = ({ g }: { g: string }) =>
  g === "mail" ? (
    <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="2.5" y="4.5" width="15" height="11" rx="2" /><path d="m3 5.5 7 5.5 7-5.5" /></svg>
  ) : g === "sms" ? (
    <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3 5.5A2.5 2.5 0 0 1 5.5 3h9A2.5 2.5 0 0 1 17 5.5v6a2.5 2.5 0 0 1-2.5 2.5H9l-4 3v-3h0A2 2 0 0 1 3 12z" /></svg>
  ) : (
    <span className="text-[15px] font-black leading-none">{g}</span>
  );

/**
 * Share a listing or store: copy the link (the one thing everyone can do), the phone's own share
 * sheet where there is one, one tap to each app, and a ready caption and picture for Instagram
 * and TikTok, which have no share links. Every link carries its channel so stores can see what worked.
 */
export function SharePanel(props: {
  baseUrl: string;
  target: ShareTarget;
  text: string;
  imagePath: string;
  locale: Locale;
  /** False when the page already puts the panel in a card. */
  framed?: boolean;
}) {
  const { baseUrl, target, text, imagePath, locale, framed = true } = props;
  const fr = locale === "fr-CA";
  const t = (x: Text) => (fr ? x.fr : x.en);
  const [copied, setCopied] = useState<"link" | "caption" | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection after hydration
  useEffect(() => setCanNativeShare(typeof navigator.share === "function"), []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const link = shareIntent(baseUrl, target, "copy_link", text).url;
  const shown = link.replace(/^https?:\/\//, "").replace(/\?.*$/, "");
  const what = target.kind === "listing" ? (fr ? "cette annonce" : "this listing") : (fr ? "cette boutique" : "this store");

  async function copy(kind: "link" | "caption", channel: ShareChannel) {
    const { url } = shareIntent(baseUrl, target, channel, text);
    try {
      await navigator.clipboard.writeText(kind === "link" ? url : `${text}\n${url}`);
    } catch {
      return; // Clipboard blocked: the link stays visible to copy by hand.
    }
    setCopied(kind);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2500);
    beacon(target, channel, locale);
  }

  async function nativeShare() {
    const { url } = shareIntent(baseUrl, target, "native", text);
    try {
      await navigator.share({ title: text, text, url });
      beacon(target, "native", locale);
    } catch {
      // User closed the share sheet.
    }
  }

  const tick = <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>;

  return (
    <section aria-labelledby="share-heading" className={`@container flex flex-col gap-5 ${framed ? "rounded-2xl border border-line bg-white p-5 sm:p-6" : ""}`}>
      <div className="flex flex-col gap-1">
        <h2 id="share-heading" className="text-lg font-bold text-ink">{fr ? `Partager ${what}` : `Share ${what}`}</h2>
        <p className="text-sm text-zinc-600">{fr ? "Chaque lien indique d'où viennent les visiteurs." : "Each link shows where your visitors came from."}</p>
      </div>

      {/* 1. The link: copy it, or use the phone's share sheet. */}
      <div className="flex flex-col gap-2 @lg:flex-row">
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line-strong bg-fog px-3">
          <span className="sr-only">{fr ? "Lien à partager" : "Link to share"}</span>
          <svg viewBox="0 0 20 20" className="size-4 shrink-0 text-zinc-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5L10 5M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1" /></svg>
          <input readOnly value={shown} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 truncate bg-transparent text-[15px] text-ink outline-none" />
        </label>
        <div className="flex gap-2">
          <button type="button" onClick={() => copy("link", "copy_link")}
            className={`press inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl px-5 font-semibold text-white @lg:flex-none ${copied === "link" ? "bg-kelp" : "bg-ink hover:bg-zinc-800"}`}>
            {copied === "link" ? <>{tick}{fr ? "Copié" : "Copied"}</> : (fr ? "Copier le lien" : "Copy link")}
          </button>
          {canNativeShare ? (
            <button type="button" onClick={nativeShare}
              className="press inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-rent px-5 font-semibold text-white hover:bg-rent-dark @lg:flex-none">
              <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13V3M6 6.5 10 2.5l4 4M4 10v6a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 16 16v-6" /></svg>
              {fr ? "Partager…" : "Share…"}
            </button>
          ) : null}
        </div>
      </div>

      {/* 2. Straight to an app. */}
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-zinc-700">{fr ? "Envoyer avec" : "Send with"}</h3>
        <ul className="grid grid-cols-1 gap-2 @[17rem]:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4">
          {SEND.map((s) => {
            const intent = shareIntent(baseUrl, target, s.channel, text);
            const external = s.channel !== "email" && s.channel !== "sms";
            return (
              <li key={s.channel}>
                <a href={intent.href ?? intent.url} target={external ? "_blank" : undefined} rel="noopener noreferrer"
                  onClick={() => beacon(target, s.channel, locale)}
                  className="press group flex h-full items-center gap-3 rounded-xl border border-line p-2.5 hover:border-ink hover:bg-fog">
                  <span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-lg text-white ${s.tone}`}><Glyph g={s.glyph} /></span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-[15px] font-semibold text-ink">{t(s.label)}</span>
                    <span className="truncate text-xs text-zinc-500">{t(s.hint)}</span>
                  </span>
                  {external ? <span className="sr-only">{fr ? "(nouvel onglet)" : "(opens in a new tab)"}</span> : null}
                </a>
              </li>
            );
          })}
        </ul>
      </div>

      {/* 3. Instagram and TikTok have no share links: picture + caption. */}
      <div className="flex flex-col gap-3 rounded-xl bg-fog p-4 @lg:flex-row @lg:items-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- generated share image route */}
        <img src={imagePath} alt="" loading="lazy" className="aspect-[1200/630] w-full rounded-lg border border-line bg-white object-contain @lg:w-40" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-sm text-zinc-700">
            <span className="font-semibold text-ink">Instagram &amp; TikTok: </span>
            {fr ? "téléchargez l'image, publiez-la et collez la légende (le lien y est)." : "download the picture, post it, and paste the caption (the link is in it)."}
          </p>
          <p className="line-clamp-2 text-sm italic text-zinc-600">“{text}”</p>
          <div className="flex flex-wrap gap-2">
            <a href={imagePath} download onClick={() => beacon(target, "instagram", locale)}
              className="press inline-flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-white px-3.5 text-sm font-semibold text-ink hover:border-ink">
              <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 3v9M6 8.5l4 4 4-4M4 16.5h12" /></svg>
              {fr ? "Télécharger l'image" : "Download picture"}
            </a>
            <button type="button" onClick={() => copy("caption", "tiktok")}
              className={`press inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-semibold ${copied === "caption" ? "border-kelp bg-kelp text-white" : "border-line-strong bg-white text-ink hover:border-ink"}`}>
              {copied === "caption" ? <>{tick}{fr ? "Légende copiée" : "Caption copied"}</> : (fr ? "Copier la légende" : "Copy caption")}
            </button>
          </div>
        </div>
      </div>
      <p role="status" aria-live="polite" className="sr-only">{copied === "link" ? (fr ? "Lien copié" : "Link copied") : copied === "caption" ? (fr ? "Légende copiée" : "Caption copied") : ""}</p>
    </section>
  );
}
