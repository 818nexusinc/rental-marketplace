"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";

/**
 * Invisible spam guard for public forms: a field only bots fill in, and the time the form appeared
 * (forms sent in under two seconds are refused). With Cloudflare Turnstile keys set, also shows
 * Turnstile's check (usually invisible).
 */
export function BotTrap({ fr = false }: { fr?: boolean }) {
  const time = useRef<HTMLInputElement>(null);
  useEffect(() => { if (time.current) time.current.value = String(Date.now()); }, []);
  const site = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  return (
    <>
      <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
        <label>Website<input type="text" name="website_url" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
      </div>
      <input ref={time} type="hidden" name="form_shown_at" defaultValue="" />
      {site ? (
        <>
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" />
          <div className="cf-turnstile" data-sitekey={site} data-language={fr ? "fr" : "en"} data-appearance="interaction-only" />
        </>
      ) : null}
    </>
  );
}
