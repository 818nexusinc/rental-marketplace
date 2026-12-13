import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingText } from "@/components/loading-text";
import { requireUser } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { localTitle } from "@/lib/page-title";
import { getActiveStore } from "@/modules/vendors/service";
import { Scanner } from "./scanner";

export const generateMetadata = localTitle("Scan", "Scanner");
type SP = Promise<{ store?: string }>;

async function Scan({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/scan");
  const { store: storeId } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/post");
  const t = translator(user.locale);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${active.store.id}`} className="underline">{active.store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight">{t("Scan", "Scanner")}</h1>
        <p className="text-zinc-700">{t("Scan an item's barcode or QR label to open it. Supports QR, Code 128, UPC-A and EAN-13.", "Scannez le code-barres ou l'étiquette QR d'un article pour l'ouvrir. QR, Code 128, UPC-A et EAN-13.")} <Link href={`/sell/labels?store=${active.store.id}`} className="underline">{t("Print QR labels", "Imprimer des étiquettes QR")}</Link></p>
      </header>
      <Scanner organizationId={active.store.id} fr={user.locale === "fr-CA"} />
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="mx-auto w-full max-w-6xl px-6 py-10"><Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><Scan searchParams={searchParams} /></Suspense></main>;
}
