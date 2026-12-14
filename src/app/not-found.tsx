import Link from "next/link";

/** Shown for any page or listing that doesn't exist (or was taken down). */
export default function NotFound() {
  return (
    <main data-narrow className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center gap-5 px-4 py-24 text-center">
      <p className="text-6xl font-semibold tracking-tight text-zinc-300">404</p>
      <h1 className="text-3xl font-semibold sm:text-4xl">
        We couldn&apos;t find that page
        <span lang="fr" className="mt-2 block text-xl font-semibold text-zinc-500 sm:text-2xl">Page introuvable</span>
      </h1>
      <p className="max-w-md text-lg text-zinc-600">
        The item may have been rented out for good, sold or taken down. Have a look at what&apos;s available now.
        <span lang="fr-CA" className="mt-2 block text-base">L&apos;article a peut-être été vendu ou retiré. Jetez un coup d&apos;œil à ce qui est offert maintenant.</span>
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <Link href="/browse" className="press inline-flex h-12 items-center rounded-lg bg-ink px-6 font-semibold text-white">Browse items · <span lang="fr-CA">Parcourir</span></Link>
        <Link href="/" className="press inline-flex h-12 items-center rounded-lg border border-line-strong px-6 font-semibold hover:border-ink">Go home · <span lang="fr-CA">Accueil</span></Link>
      </div>
    </main>
  );
}
