import Link from "next/link";
import { ListingCard } from "@/components/listing-card";
import { listingCardsByCodes } from "@/modules/catalogue/browse";
import { collectionCodes, publishedCollections, siteSettings } from "@/modules/content/content";
import { activeFeatured } from "@/modules/content/featured";
import { FeaturedBeacon } from "@/components/featured-beacon";
import type { Locale } from "@/modules/sharing/format";
import { latestRequests } from "@/modules/requests/service";
import { RequestCard } from "./requests/request-bits";

const TONE: Record<string, string> = { rent: "bg-rent text-white", buy: "bg-buy text-white", give: "bg-give text-white", ink: "bg-ink text-white" };

/** Promotional banners set by staff (Admin → Content). */
export async function HomeBanners({ fr }: { fr: boolean }) {
  const banners = (await siteSettings()).banners.slice(0, 3);
  if (!banners.length) return null;
  return (
    <section aria-label={fr ? "À la une" : "Featured"} className="mx-auto grid w-full max-w-7xl gap-3 px-4 pt-8 sm:px-6 md:grid-cols-[repeat(auto-fit,minmax(260px,1fr))] lg:px-8">
      {banners.map((b, i) => {
        const inner = (
          <div className={`flex h-full flex-col gap-1 rounded-2xl p-5 ${TONE[b.tone ?? "ink"] ?? TONE.ink}`}>
            <p className="text-lg font-bold">{fr ? b.title_fr : b.title_en}</p>
            {(fr ? b.text_fr : b.text_en) ? <p className="text-white/90">{fr ? b.text_fr : b.text_en}</p> : null}
          </div>
        );
        return b.href && /^\/(?!\/)/.test(b.href) ? <Link key={i} href={b.href} className="press block">{inner}</Link> : <div key={i}>{inner}</div>;
      })}
    </section>
  );
}

/** Collections staff chose to show on the home page. */
export async function HomeCollections({ locale }: { locale: Locale }) {
  const fr = locale === "fr-CA";
  const collections = (await publishedCollections()).filter((c) => c.show_on_home).slice(0, 4);
  const rows = await Promise.all(collections.map(async (c) => ({ c, cards: await listingCardsByCodes(await collectionCodes(c.slug, 8)) })));
  return (
    <>
      {rows.filter((r) => r.cards.length).map(({ c, cards }) => (
        <section key={c.id} aria-labelledby={`col-${c.slug}`} className="mx-auto w-full max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <h2 id={`col-${c.slug}`} className="text-2xl font-bold sm:text-[28px]">{fr ? c.title_fr : c.title_en}</h2>
            <Link href={`/c/${c.slug}${fr ? "?lang=fr" : ""}`} className="text-[15px] font-semibold text-rent hover:underline">{fr ? "Tout voir" : "See all"}</Link>
          </div>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-x-5">{cards.map((l) => <li key={l.share_code}><ListingCard listing={l} locale={locale} /></li>)}</ul>
        </section>
      ))}
    </>
  );
}

/** Featured listings (staff-approved). Labelled as sponsored; clicks go through /f/[id] to be counted. */
export async function HomeFeatured({ locale }: { locale: Locale }) {
  const fr = locale === "fr-CA";
  const featured = await activeFeatured(8);
  if (!featured.length) return null;
  const cards = await listingCardsByCodes(featured.map((f) => f.share_code));
  const idFor = new Map(featured.map((f) => [f.share_code, f.id]));
  if (!cards.length) return null;
  return (
    <section id="featured" aria-labelledby="featured-h" className="mx-auto w-full max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
      <div className="mb-6 flex items-end gap-3">
        <h2 id="featured-h" className="text-2xl font-bold sm:text-[28px]">{fr ? "En vedette" : "Featured"}</h2>
        <span className="mb-1 rounded-full bg-fog px-2 py-0.5 text-xs font-semibold text-zinc-600">{fr ? "Commandité" : "Sponsored"}</span>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-x-5">
        {cards.map((l) => <li key={l.share_code}><ListingCard listing={l} locale={locale} href={`/f/${idFor.get(l.share_code)}`} /></li>)}
      </ul>
      <FeaturedBeacon ids={featured.map((f) => f.id)} />
    </section>
  );
}

/** "People nearby are looking for": the newest open requests, with a way to answer or ask. */
export async function HomeRequests({ locale }: { locale: Locale }) {
  const fr = locale === "fr-CA";
  const items = await latestRequests(6);
  return (
    <section aria-labelledby="requests-h" className="mx-auto w-full max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="requests-h" className="text-2xl font-semibold tracking-tight sm:text-3xl">{fr ? "Recherché près de chez vous" : "Wanted nearby"}</h2>
          <p className="mt-1 text-zinc-600">{fr ? "Vous avez l'un de ces articles? Louez-le, vendez-le ou donnez-le." : "Have one of these? Rent it out, sell it or give it away."}</p>
        </div>
        <div className="flex gap-3 text-sm font-semibold">
          <Link href="/requests/new" className="text-rent underline">{fr ? "Demander un article" : "Ask for an item"}</Link>
          {items.length ? <Link href="/requests" className="text-rent underline">{fr ? "Tout voir" : "See all"}</Link> : null}
        </div>
      </div>
      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-zinc-600">{fr ? "Vous ne trouvez pas ce qu'il vous faut? Demandez-le et les gens qui l'ont vous répondront." : "Can't find what you need? Ask for it and people who have one will answer."}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((r) => <RequestCard key={r.id} r={r} fr={fr} />)}</div>
      )}
    </section>
  );
}
