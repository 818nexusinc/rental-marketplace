import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OrderConversation } from "@/components/order-conversation";
import { requireUser } from "@/lib/auth";
import { getConversation, markRead } from "@/modules/messages/messages";
import { LoadingText } from "@/components/loading-text";
import { localTitle } from "@/lib/page-title";

export const generateMetadata = localTitle("Conversation", "Conversation", { robots: { index: false } });

type Props = { params: Promise<{ number: string }> };

async function StoreConversation({ params }: Props) {
  const { number } = await params;
  if (!/^RM-[0-9A-F]{10}$/.test(number)) notFound();
  const user = await requireUser(`/sell/messages/${number}`);
  const fr = user.locale === "fr-CA";
  const convo = await getConversation(number);
  if (!convo || convo.conversation.side !== "store") notFound();
  const c = convo.conversation;
  await markRead(c.vendor_order_id);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-zinc-500">
          <Link href={`/sell/messages?store=${c.organization_id}`} className="underline">Messages</Link>
          {" · "}<Link href={`/sell/orders?store=${c.organization_id}`} className="underline">{fr ? "Commandes" : "Orders"}</Link>
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{fr ? "Commande" : "Order"} {number}</h1>
        <p className="text-zinc-600">{c.store_name}</p>
      </header>
      <OrderConversation conversation={c} messages={convo.messages} fr={fr} />
    </div>
  );
}

export default function StoreConversationPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Suspense fallback={<LoadingText en="Loading…" fr="Chargement…" />}><StoreConversation params={props.params} /></Suspense>
    </main>
  );
}
