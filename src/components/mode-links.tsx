"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

export interface ModeLink { href: string; mode: "rent" | "buy" | "free" | "want"; mark: string; label: string }

const THEME = { rent: "theme-rent", buy: "theme-buy", free: "theme-give", want: "theme-want" } as const;
export const modeLinkClass = "flex h-10 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1 text-[12.5px] font-semibold transition-colors min-[400px]:gap-1.5 min-[400px]:px-1.5 min-[400px]:text-[13px] sm:gap-2 sm:px-4 sm:text-[15px]";
const idle = "bg-fog text-ink hover:bg-zinc-200 lg:bg-transparent lg:hover:bg-fog";

/** Rent / Buy / Give away links; the one you're in fills with its own colour. */
export function ModeLinks({ links }: { links: ModeLink[] }) {
  const path = usePathname();
  const mode = useSearchParams().get("mode");
  return links.map((m) => {
    const on = (path === "/browse" && mode === m.mode) || (m.mode === "free" && path === "/give") || (m.mode === "want" && path.startsWith("/requests"));
    return (
      <Link key={m.href} href={m.href} aria-current={on ? "page" : undefined}
        className={`${THEME[m.mode]} ${modeLinkClass} ${on ? "bg-accent text-white" : idle}`}>
        <span className={on ? "mark bg-white" : `mark ${m.mark}`} aria-hidden="true" />{m.label}
      </Link>
    );
  });
}

export function ModeLinksStatic({ links }: { links: ModeLink[] }) {
  return links.map((m) => (
    <Link key={m.href} href={m.href} className={`${modeLinkClass} ${idle}`}>
      <span className={`mark ${m.mark}`} aria-hidden="true" />{m.label}
    </Link>
  ));
}
