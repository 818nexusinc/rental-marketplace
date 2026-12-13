import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/form";
import { requireUser } from "@/lib/auth";
import { localTitle } from "@/lib/page-title";
import { myRequests } from "@/modules/requests/service";
import { WantChips } from "../request-bits";

export const generateMetadata = localTitle("My requests", "Mes demandes");
const LABEL: Record<string, [string, string]> = { open: ["Open", "Ouverte"], found: ["Found", "Trouvé"], closed: ["Closed", "Fermée"], expired: ["Expired", "Expirée"] };
const isExpired = (r: { status: string; expires_at: string }) => r.status === "open" && new Date(r.expires_at).getTime() < Date.now();

async function Mine() {
  const user = await requireUser("/requests/mine");
  const fr = user.locale === "fr-CA";
  const rows = (await myRequests(user.id)).map((r) => ({ ...r, shown: isExpired(r) ? "expired" : r.status }));
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{fr ? "Mes demandes" : "My requests"}</h1>
        <Link href="/requests/new" className={buttonClass}>{fr ? "Demander un article" : "Ask for an item"}</Link>
      </header>
      {rows.length === 0 ? <p className="text-zinc-600">{fr ? "Vous n'avez encore rien demandé." : "You haven't asked for anything yet."}</p> : (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/requests/${r.id}`} className="press flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white p-3">
                <span className="flex-1 font-semibold">{r.title}</span>
                <WantChips wants={r.wants} fr={fr} />
                <span className="text-sm text-zinc-500">{LABEL[r.shown]?.[fr ? 1 : 0]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Mine /></Suspense>
    </main>
  );
}
