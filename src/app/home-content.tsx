import Link from "next/link";
import { ListingCard } from "@/components/listing-card";
import { listingCardsByCodes } from "@/modules/catalogue/browse";
import { collectionCodes, publishedCollections, siteSettings } from "@/modules/content/content";
import type { Locale } from "@/modules/sharing/format";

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
