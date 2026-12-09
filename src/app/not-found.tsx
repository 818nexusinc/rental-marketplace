import Link from "next/link";

/** Shown for any page or listing that doesn't exist (or was taken down). */
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center gap-6 px-4 py-20 text-center">
      <svg viewBox="0 0 320 170" className="w-72" aria-hidden="true">
        <path d="M6 14 Q160 64 314 14" stroke="var(--color-ink)" strokeWidth="3" fill="none" />
        <rect x="96" y="28" width="9" height="18" rx="2" fill="var(--color-buy)" stroke="var(--color-ink)" strokeWidth="2" />
        <rect x="216" y="28" width="9" height="18" rx="2" fill="var(--color-rent)" stroke="var(--color-ink)" strokeWidth="2" />
        <line x1="220" y1="44" x2="220" y2="70" stroke="var(--color-ink)" strokeWidth="2" />
        <g transform="rotate(-24 150 140)">
          <rect x="105" y="112" width="96" height="52" rx="12" fill="var(--color-give)" stroke="var(--color-ink)" strokeWidth="2.5" />
          <circle cx="153" cy="124" r="5" fill="#fff" stroke="var(--color-ink)" strokeWidth="2" />
          <text x="153" y="152" textAnchor="middle" fontFamily="var(--font-heading)" fontWeight="800" fontSize="20" fill="var(--color-ink)">404</text>
        </g>
      </svg>
      <h1 className="text-3xl font-extrabold text-ink sm:text-4xl">
        This tag fell off the line
        <span lang="fr" className="mt-2 block text-xl font-bold text-zinc-600 sm:text-2xl">Cette étiquette est tombée de la corde</span>
      </h1>
      <p className="max-w-md text-lg text-zinc-700">
        The page or item may have been removed, or the link has a typo. / La page ou l&apos;article a peut-être été retiré, ou le lien contient une erreur.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/browse" className="press inline-flex min-h-12 items-center rounded-full border-2 border-ink bg-rent px-6 font-bold text-white shadow-ink-sm">
          Browse items / Parcourir
        </Link>
        <Link href="/" className="press inline-flex min-h-12 items-center rounded-full border-2 border-ink bg-white px-6 font-bold text-ink">
          Home / Accueil
        </Link>
      </div>
    </main>
  );
}
