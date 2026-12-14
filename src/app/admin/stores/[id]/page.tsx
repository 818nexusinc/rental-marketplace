import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Store support view", robots: { index: false } };

const twoHoursAgo = () => new Date(Date.now() - 2 * 3600_000).toISOString();

/** Read-only. Opening it needs a logged reason (open_support_view); without one recent, staff go back. */
async function StoreView({ params }: { params: Promise<{ id: string }> }) {
  const { user, roles } = await requireStaff("/admin/users");
  if (!hasAny(roles, ["support", "compliance", "admin", "super_admin"])) redirect("/admin");
  const { id } = await params;
  const { fr, t } = await staffT();
  const db = createSupabaseAdminClient();
  const recent = await db.from("staff_support_views").select("id").eq("organization_id", id).eq("staff_profile_id", user.id)
    .gt("created_at", twoHoursAgo()).limit(1);
  if (!recent.data?.length) redirect("/admin/users?notice=reason_required");
  const { data: store } = await db.from("organizations").select("id, display_name, handle, kind, status, city, created_at, plan_id, payouts_enabled").eq("id", id).maybeSingle();
  if (!store) notFound();
  const [listings, orders, docs, answers] = await Promise.all([
    db.from("products").select("title, status, share_code, updated_at").eq("organization_id", id).order("updated_at", { ascending: false }).limit(50),
    db.from("vendor_orders").select("id, created_at, orders(order_number, status, is_sandbox)").eq("organization_id", id).order("created_at", { ascending: false }).limit(30),
    db.from("store_documents").select("kind, review_status, expires_on").eq("organization_id", id),
    db.from("store_signup_answers").select("answer, signup_questions(label_en, label_fr)").eq("organization_id", id),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <p className="rounded-lg bg-zinc-50 p-3 text-sm">{t("Read-only support view. Nothing here can be changed, and this visit is shown to the store.", "Vue de soutien en lecture seule. Rien ne peut être modifié ici, et cette visite est montrée à la boutique.")}</p>
      <h1 className="text-3xl font-semibold tracking-tight">{store.display_name}</h1>
      <p className="text-sm text-zinc-600">{store.kind} · {store.status} · {store.city} · {t("since", "depuis le")} {String(store.created_at).slice(0, 10)} · {t("payouts", "versements")} {store.payouts_enabled ? t("on", "actifs") : t("not set up", "non configurés")}
        {store.handle ? <> · <Link href={`/v/${store.handle}`} className="underline">{t("public page", "page publique")}</Link></> : null}</p>
      <section><h2 className="mb-2 text-lg font-semibold">{t("Listings", "Annonces")}</h2>
        <ul className="text-sm">{(listings.data ?? []).map((l) => <li key={l.share_code}>{l.title} · {l.status}</li>)}</ul></section>
      <section><h2 className="mb-2 text-lg font-semibold">{t("Recent orders", "Commandes récentes")}</h2>
        <ul className="text-sm">{(orders.data ?? []).map((o) => { const ord = o.orders as unknown as { order_number: string; status: string; is_sandbox: boolean } | null;
          return <li key={o.id}>{ord?.order_number} · {ord?.status}{ord?.is_sandbox ? t(" · sandbox", " · test") : ""}</li>; })}</ul></section>
      <section><h2 className="mb-2 text-lg font-semibold">{t("Documents", "Documents")}</h2>
        <ul className="text-sm">{(docs.data ?? []).map((d, i) => <li key={i}>{d.kind} · {d.review_status}{d.expires_on ? ` · ${t("expires", "échéance")} ${d.expires_on}` : ""}</li>)}</ul></section>
      <section><h2 className="mb-2 text-lg font-semibold">{t("Sign-up answers", "Réponses d'inscription")}</h2>
        <ul className="text-sm">{(answers.data ?? []).map((a, i) => <li key={i}><strong>{(() => { const q = a.signup_questions as unknown as { label_en: string; label_fr: string } | null; return fr ? q?.label_fr : q?.label_en; })()}</strong> : {a.answer}</li>)}</ul></section>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <main className="w-full px-6 py-10"><Suspense fallback={<p className="text-zinc-500">…</p>}><StoreView params={params} /></Suspense></main>;
}
