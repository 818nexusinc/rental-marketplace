"use client";

import { useEffect, useState } from "react";
import { shareIntent, type ShareChannel, type ShareTarget } from "@/modules/sharing/links";

type Locale = "en-CA" | "fr-CA";

const LABELS: Record<string, { en: string; fr: string }> = {
  heading: { en: "Share", fr: "Partager" },
  native: { en: "Share…", fr: "Partager…" },
  facebook: { en: "Facebook", fr: "Facebook" },
  whatsapp: { en: "WhatsApp", fr: "WhatsApp" },
  x: { en: "X", fr: "X" },
  linkedin: { en: "LinkedIn", fr: "LinkedIn" },
  pinterest: { en: "Pinterest", fr: "Pinterest" },
  email: { en: "Email", fr: "Courriel" },
  sms: { en: "Text message", fr: "Texto" },
  instagram: { en: "Copy for Instagram", fr: "Copier pour Instagram" },
  tiktok: { en: "Copy for TikTok", fr: "Copier pour TikTok" },
  copy_link: { en: "Copy link", fr: "Copier le lien" },
  copied: { en: "Link copied", fr: "Lien copié" },
  image: { en: "Download share image", fr: "Télécharger l'image" },
};

const t = (key: string, locale: Locale) => (locale === "fr-CA" ? LABELS[key].fr : LABELS[key].en);

const INTENT_CHANNELS: ShareChannel[] = ["facebook", "whatsapp", "x", "linkedin", "pinterest", "email", "sms"];
const COPY_CHANNELS: ShareChannel[] = ["instagram", "tiktok", "copy_link"];

function beacon(target: ShareTarget, channel: ShareChannel, locale: Locale) {
  const payload = JSON.stringify({ target, channel, locale });
  if (!navigator.sendBeacon?.("/api/share-events", new Blob([payload], { type: "application/json" }))) {
    void fetch("/api/share-events", { method: "POST", body: payload, headers: { "content-type": "application/json" }, keepalive: true });
  }
}

export function SharePanel(props: {
  baseUrl: string;
  target: ShareTarget;
  text: string;
  imagePath: string;
  locale: Locale;
}) {
  const { baseUrl, target, text, imagePath, locale } = props;
  const [copied, setCopied] = useState<ShareChannel | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection after hydration
  useEffect(() => setCanNativeShare(typeof navigator.share === "function"), []);

  async function copy(channel: ShareChannel) {
    const { url } = shareIntent(baseUrl, target, channel, text);
    await navigator.clipboard.writeText(channel === "copy_link" ? url : `${text} ${url}`);
    setCopied(channel);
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

  const btn = "rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-emerald-600";

  return (
    <section aria-labelledby="share-heading" className="flex flex-col gap-3">
      <h2 id="share-heading" className="text-sm font-semibold uppercase tracking-wide text-zinc-500">{t("heading", locale)}</h2>
      <div className="flex flex-wrap gap-2">
        {canNativeShare ? (
          <button type="button" className={btn} onClick={nativeShare}>{t("native", locale)}</button>
        ) : null}
        {INTENT_CHANNELS.map((channel) => {
          const intent = shareIntent(baseUrl, target, channel, text);
          return (
            <a
              key={channel}
              className={btn}
              href={intent.href ?? intent.url}
              target={channel === "email" || channel === "sms" ? undefined : "_blank"}
              rel="noopener noreferrer"
              onClick={() => beacon(target, channel, locale)}
            >
              {t(channel, locale)}
            </a>
          );
        })}
        {COPY_CHANNELS.map((channel) => (
          <button key={channel} type="button" className={btn} onClick={() => copy(channel)}>
            {copied === channel ? t("copied", locale) : t(channel, locale)}
          </button>
        ))}
        <a className={btn} href={imagePath} download>{t("image", locale)}</a>
      </div>
    </section>
  );
}
