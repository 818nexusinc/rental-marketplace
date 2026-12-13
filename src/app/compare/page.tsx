import Link from "next/link";
import { Suspense } from "react";
import { publicStorageUrl } from "@/lib/supabase/public";
import { requestLocale } from "@/lib/locale";
import { listingDetails } from "@/modules/catalogue/details";
import { formatCad } from "@/modules/sharing/format";
import { getPublicListing, type PublicListing } from "@/modules/sharing/queries";

export const metadata = { title: "Compare", robots: { index: false } };
type SP = Promise<{ codes?: string; lang?: string }>;

const CONDITION: Record<string, [string, string]> = { new: ["New", "Neuf"], like_new: ["Like new", "Comme neuf"], good: ["Good", "Bon"], fair: ["Fair", "Passable"], refurbished: ["Refurbished", "Remis à neuf"] };

async function Compare({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const locale = await requestLocale(sp.lang);
  const fr = locale === "fr-CA";
  const codes = [...new Set((sp.codes ?? "").split(",").filter((c) => /^[A-Za-z0-9_-]{4,32}$/.test(c)))].slice(0, 4);
  const listings = (await Promise.all(codes.map((c) => getPublicListing(c)))).filter((l): l is PublicListing => l !== null);
  const details = new Map((await listingDetails(listings.map((l) => l.share_code))).map((d) => [d.share_code, d]));
  const money = (c: number | null | undefined) => (c == null ? "—" : formatCad(c, locale));
  if (listings.length < 2) {
    return <p className="text-zinc-600">{fr ? "Choisissez au moins deux articles avec « Comparer » dans la recherche." : "Pick at least two items with “Compare” while browsing."} <Link href={`/browse${fr ? "?lang=fr" : ""}`} className="underline">{fr ? "Parcourir" : "Browse"}</Link></p>;
  }
  const attrKeys = [...new Set(listings.flatMap((l) => Object.keys(details.get(l.share_code)?.attributes ?? {})))];
  const rows: [string, (l: PublicListing) => React.ReactNode][] = [
    [fr ? "Boutique" : "Store", (l) => `${l.vendor_name}${l.vendor_city ? ` · ${l.vendor_city}` : ""}`],
    [fr ? "État" : "Condition", (l) => CONDITION[l.condition]?.[fr ? 1 : 0] ?? l.condition],
    [fr ? "Marque / modèle" : "Brand / model", (l) => [details.get(l.share_code)?.brand, details.get(l.share_code)?.model].filter(Boolean).join(" · ") || "—"],
    [fr ? "Par jour" : "Per day", (l) => money(l.daily_rate_cents)],
    [fr ? "Par semaine" : "Per week", (l) => money(l.weekly_rate_cents)],
    [fr ? "Par mois" : "Per month", (l) => money(details.get(l.share_code)?.monthly_rate_cents)],
    [fr ? "Dépôt remboursable" : "Refundable deposit", (l) => (l.daily_rate_cents != null ? money(l.deposit_cents ?? 0) : "—")],
    [fr ? "Durée minimale" : "Minimum rental", (l) => (l.daily_rate_cents != null ? `${l.min_rental_days ?? 1} ${fr ? "j" : "day(s)"}` : "—")],
    [fr ? "Réservation" : "Booking", (l) => (l.daily_rate_cents == null ? "—" : l.booking_mode === "request" ? (fr ? "Sur demande" : "On request") : (fr ? "Immédiate" : "Instant"))],
    [fr ? "Prix d'achat" : "Purchase price", (l) => (l.sale_price_cents === 0 ? (fr ? "Gratuit" : "Free") : money(l.sale_price_cents))],
    ...attrKeys.map((k) => [k.replace(/_/g, " "), (l: PublicListing) => details.get(l.share_code)?.attributes?.[k] ?? "—"] as [string, (l: PublicListing) => React.ReactNode]),
  ];
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{fr ? "Comparer" : "Compare"}</h1>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-40" />
              {listings.map((l) => (
                <th key={l.share_code} className="p-2 text-left align-top font-normal">
                  <Link href={`/l/${l.share_code}${fr ? "?lang=fr" : ""}`} className="flex flex-col gap-2">
                    <span className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-fog">
                      {l.photo_paths[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element -- Supabase public storage
                        <img src={publicStorageUrl(l.photo_paths[0])} alt="" className="size-full object-cover" />
                      ) : null}
                    </span>
                    <span className="font-semibold text-ink underline">{l.title}</span>
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, cell]) => (
              <tr key={label} className="border-t border-line">
                <th scope="row" className="p-2 text-left align-top font-medium text-zinc-600 capitalize">{label}</th>
                {listings.map((l) => <td key={l.share_code} className="p-2 align-top tabular-nums">{cell(l)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6"><Suspense fallback={<p className="text-zinc-500">…</p>}><Compare searchParams={searchParams} /></Suspense></main>;
}
