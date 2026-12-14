import Link from "next/link";
import { formatCad } from "@/modules/sharing/format";
import type { ItemRequest } from "@/modules/requests/service";
import type { Want } from "@/modules/requests/schema";

const WANT_STYLE: Record<Want, { en: string; fr: string; tone: string }> = {
  rent: { en: "Rent", fr: "Louer", tone: "bg-rent-soft text-rent-dark" },
  buy: { en: "Buy", fr: "Acheter", tone: "bg-buy-soft text-buy-dark" },
  free: { en: "Free", fr: "Gratuit", tone: "bg-give-soft text-give-dark" },
};

export function WantChips({ wants, fr }: { wants: Want[]; fr: boolean }) {
  return (
    <span className="flex flex-wrap gap-1">
      {wants.map((w) => <span key={w} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${WANT_STYLE[w].tone}`}>{fr ? WANT_STYLE[w].fr : WANT_STYLE[w].en}</span>)}
    </span>
  );
}

export function whenNeeded(r: { needed_from: string | null; needed_to: string | null }, fr: boolean): string | null {
  const d = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric", timeZone: "UTC" });
  if (r.needed_from && r.needed_to) return `${d(r.needed_from)} – ${d(r.needed_to)}`;
  if (r.needed_from) return fr ? `à partir du ${d(r.needed_from)}` : `from ${d(r.needed_from)}`;
  return null;
}

export function RequestCard({ r, fr }: { r: ItemRequest; fr: boolean }) {
  const when = whenNeeded(r, fr);
  return (
    <Link href={`/requests/${r.id}`} className="press flex flex-col gap-2 rounded-2xl border border-line bg-white p-4 hover:border-line-strong">
      <div className="flex items-start justify-between gap-3">
        <h2 title={r.title} className="min-w-0 truncate text-lg font-semibold leading-snug text-ink">{r.title}</h2>
        <WantChips wants={r.wants} fr={fr} />
      </div>
      {r.details ? <p className="line-clamp-2 text-sm text-zinc-600">{r.details}</p> : null}
      <p className="mt-auto flex flex-wrap gap-x-3 text-sm text-zinc-500">
        <span>{r.city} ({r.postal_prefix})</span>
        {r.budget_cents != null ? <span>{fr ? "Budget" : "Budget"} {formatCad(r.budget_cents, fr ? "fr-CA" : "en-CA")}</span> : null}
        {when ? <span>{when}</span> : null}
        {r.category_en ? <span>{fr ? r.category_fr : r.category_en}</span> : null}
        <span>{r.offers === 0 ? (fr ? "Aucune réponse" : "No answers yet") : fr ? `${r.offers} réponse(s)` : `${r.offers} answer${r.offers === 1 ? "" : "s"}`}</span>
      </p>
    </Link>
  );
}
