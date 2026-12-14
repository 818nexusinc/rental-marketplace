import { redirect } from "next/navigation";
import { Suspense } from "react";
import QRCode from "qrcode";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { listMyListings } from "@/modules/listings/service";
import { getActiveStore } from "@/modules/vendors/service";
import { PrintButton } from "@/app/invoice/[number]/print-button";

export const generateMetadata = localTitle("QR labels", "Étiquettes QR");
type SP = Promise<{ store?: string; ids?: string }>;

/** Printable labels: the listing's link as a QR code, its title and SKU. Scanning opens the listing. */
async function Labels({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/labels");
  const { store: storeId, ids } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/post");
  const t = translator(user.locale);
  const wanted = new Set((ids ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)));
  const listings = (await listMyListings(active.store.id)).filter((l) => (wanted.size ? wanted.has(l.id) : l.status === "published")).slice(0, 60);
  const base = siteUrl().replace(/\/$/, "");
  const labels = await Promise.all(listings.map(async (l) => ({
    id: l.id, title: l.title, sku: l.sku ?? null, code: l.share_code,
    svg: await QRCode.toString(`${base}/l/${l.share_code}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" }),
  })));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="text-3xl font-semibold tracking-tight">{t("QR labels", "Étiquettes QR")}</h1>
        <PrintButton label={t("Print labels", "Imprimer")} />
      </div>
      {labels.length === 0 ? <p className="text-zinc-600">{t("No published listings yet.", "Aucune annonce publiée pour l'instant.")}</p> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-3">
          {labels.map((l) => (
            <li key={l.id} className="flex break-inside-avoid flex-col items-center gap-1 rounded-lg border border-line p-3 text-center text-xs">
              <div className="w-28" dangerouslySetInnerHTML={{ __html: l.svg }} />
              <span title={l.title} className="truncate font-semibold">{l.title}</span>
              <span className="font-mono text-zinc-600">{l.sku ?? l.code}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="mx-auto w-full max-w-6xl px-6 py-10 print:p-0"><Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Labels searchParams={searchParams} /></Suspense></main>;
}
