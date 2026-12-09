import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { myConversations } from "@/modules/messages/messages";
import { getActiveStore } from "@/modules/vendors/service";
import { translator } from "@/lib/i18n";
import type { Locale } from "@/modules/sharing/format";
import { LoadingText } from "@/components/loading-text";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Messages", "Messages");

type SP = Promise<{ store?: string }>;

const when = (iso: string, locale: Locale) => new Intl.DateTimeFormat(locale, { timeZone: "America/Moncton", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

async function Inbox({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/messages");
  const { store: storeId } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const conversations = await myConversations(store.id);
  const t = translator(user.locale);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Messages</h1>
        <p className="text-zinc-700">{t("Conversations with customers about their orders. Start one from any order in ", "Conversations avec les clients au sujet de leurs commandes. Commencez-en une à partir de n'importe quelle commande dans ")}<Link href={`/sell/orders?store=${store.id}`} className="text-emerald-800 underline">{t("Orders", "Commandes")}</Link>{t(". Keep payments on the platform.", ". Gardez les paiements sur la plateforme.")}</p>
      </header>
      {conversations.length === 0 ? <p className="text-zinc-600">{t("No messages yet.", "Aucun message pour l'instant.")}</p> : (
        <ul className="flex flex-col divide-y divide-zinc-100 rounded-xl border border-zinc-200">
          {conversations.map((c) => (
            <li key={c.vendor_order_id}>
              <Link href={`/sell/messages/${c.order_number}`} className="flex items-center justify-between gap-4 p-4 hover:bg-zinc-50">
                <span className="flex flex-col"><span className="font-medium text-zinc-900">{t("Order", "Commande")} {c.order_number}</span><span className="text-sm text-zinc-500">{t("Last message", "Dernier message")} {when(c.last_message_at, user.locale)}</span></span>
                {c.unread ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-900">{c.unread} {t("new", c.unread > 1 ? "nouveaux" : "nouveau")}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function MessagesPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading messages…" fr="Chargement des messages…" />}><Inbox searchParams={props.searchParams} /></Suspense>
    </main>
  );
}
