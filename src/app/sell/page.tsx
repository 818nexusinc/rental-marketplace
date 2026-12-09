import Link from "next/link";
import { myConversations } from "@/modules/messages/messages";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SharePanel } from "@/components/share-panel";
import { requireUser } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { getShareStats, listMyOrganizations } from "@/modules/vendors/service";
import { locateStore } from "@/modules/geo/stores";

export const metadata = { title: "Your store" };

const CHANNEL_NAMES: Record<string, string> = {
  facebook: "Facebook", instagram: "Instagram", whatsapp: "WhatsApp", x: "X", linkedin: "LinkedIn", pinterest: "Pinterest",
  tiktok: "TikTok", email: "Email", sms: "Text message", copy_link: "Copied link", native: "Phone share", qr: "QR code", other: "Other",
};

type SP = Promise<{ store?: string; welcome?: string }>;

async function Dashboard({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell");
  const orgs = await listMyOrganizations(user.id);
  if (orgs.length === 0) redirect("/sell/onboarding");
  const { store: storeId, welcome } = await searchParams;
  const org = orgs.find((o) => o.id === storeId) ?? orgs[0];
  const [stats, located, conversations] = await Promise.all([getShareStats(org.id), locateStore(org.id), myConversations(org.id)]);
  const unreadMessages = conversations.reduce((n, c) => n + c.unread, 0);
  const baseUrl = siteUrl();
  const storeUrl = org.handle ? `${baseUrl.replace(/\/$/, "")}/v/${org.handle}` : null;

  return (
    <div className="flex flex-col gap-8">
      {welcome ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">
          Your store is live. Share your link below so your followers can find you.
        </p>
      ) : null}

      {located === "check_address" || located === "not_found" ? (
        <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          We couldn&apos;t match your pick-up address exactly on the map, so “near me” searches may place your store roughly.
          Check the street and postal code; contact us if they&apos;re right.
        </p>
      ) : null}

      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{org.display_name}</h1>
        {storeUrl ? <a href={storeUrl} className="text-emerald-800 underline">{storeUrl.replace(/^https?:\/\//, "")}</a> : null}
        {orgs.length > 1 ? (
          <nav aria-label="Your stores" className="mt-2 flex gap-3 text-sm">
            {orgs.map((o) => <Link key={o.id} href={`/sell?store=${o.id}`} className={o.id === org.id ? "font-semibold" : "text-zinc-600 underline"}>{o.display_name}</Link>)}
          </nav>
        ) : null}
      </header>

      {org.handle ? (
        <div className="rounded-xl border border-zinc-200 p-5">
          <SharePanel baseUrl={baseUrl} target={{ kind: "storefront", handle: org.handle }} text={`Check out ${org.display_name}`} imagePath={`/v/${org.handle}/opengraph-image`} locale={user.locale} />
        </div>
      ) : null}

      <section aria-labelledby="reach" className="flex flex-col gap-3">
        <h2 id="reach" className="text-xl font-semibold text-zinc-900">Where your visitors come from</h2>
        {stats.length === 0 ? (
          <p className="text-zinc-600">No visits from shared links yet. Each platform gets its own link, so you&apos;ll see here which one brings people in.</p>
        ) : (
          <table className="w-full max-w-xl text-left text-sm">
            <thead><tr className="border-b border-zinc-200 text-zinc-500"><th className="py-2">Platform</th><th className="py-2 text-right">Shares</th><th className="py-2 text-right">Visits</th><th className="py-2 text-right">Orders</th></tr></thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.channel} className="border-b border-zinc-100">
                  <td className="py-2">{CHANNEL_NAMES[s.channel] ?? s.channel}</td>
                  <td className="py-2 text-right tabular-nums">{s.shares}</td>
                  <td className="py-2 text-right tabular-nums">{s.visits}</td>
                  <td className="py-2 text-right tabular-nums">{s.orders_confirmed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="next" className="rounded-xl border border-zinc-200 p-5">
        <h2 id="next" className="font-semibold text-zinc-900">Next steps</h2>
        <ul className="mt-2 list-disc pl-5 text-sm text-zinc-700">
          <li><Link href={`/sell/orders?store=${org.id}`} className="text-emerald-800 underline">Orders</Link>: hand over rentals and sales, record returns.</li>
          <li><Link href={`/sell/messages?store=${org.id}`} className="text-emerald-800 underline">Messages</Link>{unreadMessages ? ` (${unreadMessages} new)` : ""}: talk to customers about pick-up and delivery.</li>
          <li><Link href={`/sell/listings?store=${org.id}`} className="text-emerald-800 underline">Add and manage your items</Link>. Each one gets its own link to share.</li>
          <li><Link href={`/sell/reviews?store=${org.id}`} className="text-emerald-800 underline">Reviews</Link>: read and reply to what customers say.</li>
          <li><Link href={`/sell/delivery?store=${org.id}`} className="text-emerald-800 underline">Delivery</Link>: deliver orders yourself for a fee you set.</li>
          <li><Link href={`/sell/insurance?store=${org.id}`} className="text-emerald-800 underline">Insurance certificate</Link>: upload it to show a verified insurance badge.</li>
          <li><Link href={`/sell/payouts?store=${org.id}`} className="text-emerald-800 underline">{org.payouts_enabled ? "Payouts are set up" : "Set up payouts"}</Link>{org.payouts_enabled ? "." : " before your first paid order."}</li>
        </ul>
      </section>
    </div>
  );
}

export default function SellPage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading your store…</p>}>
        <Dashboard searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
