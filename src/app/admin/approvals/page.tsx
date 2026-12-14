import Link from "next/link";
import { FitImage } from "@/components/fit-image";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireStaff } from "@/modules/admin/staff";
import { staffT } from "@/lib/staff-lang";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicStorageUrl } from "@/lib/supabase/public";
import { approvalSettingsAction, decideStoreAction, removeRequestAction, reviewListingAction } from "./actions";

export const metadata = { title: "Approvals", robots: { index: false } };
const NOTICES: Record<string, [string, string]> = {
  saved: ["Saved.", "Enregistré."], not_allowed: ["Your role can't do that (compliance or admin).", "Votre rôle ne permet pas cela (conformité ou administration)."],
  failed: ["That didn't work (already decided?).", "Ça n'a pas fonctionné (déjà tranché?)."],
};

async function Approvals({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  await requireStaff("/admin/approvals");
  const { fr, t } = await staffT();
  const { notice } = await searchParams;
  const db = createSupabaseAdminClient();
  const [listings, stores, requests, settings] = await Promise.all([
    db.from("products").select("id, title, description, photo_paths, share_code, organizations(display_name, handle), categories(name_en)").eq("status", "pending_review").order("updated_at").limit(50)
      .then((r) => (r.data ?? []) as unknown as { id: string; title: string; description: string; photo_paths: string[]; organizations: { display_name: string; handle: string | null }; categories: { name_en: string } }[]),
    db.from("organizations").select("id, display_name, kind, created_at, bio").eq("status", "onboarding").order("created_at").limit(50)
      .then((r) => (r.data ?? []) as { id: string; display_name: string; kind: string; created_at: string; bio: string | null }[]),
    db.from("item_requests").select("id, title, details, city, created_at").eq("status", "open").order("created_at", { ascending: false }).limit(30)
      .then((r) => (r.data ?? []) as { id: string; title: string; details: string; city: string; created_at: string }[]),
    db.from("platform_settings").select("key, value").then((r) => new Map((r.data ?? []).map((x) => [x.key as string, x.value]))),
  ]);
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">{t("Approvals", "Approbations")}</h1>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}
      <form action={approvalSettingsAction} className="flex flex-wrap items-center gap-4 rounded-xl border border-line p-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="reviewAll" defaultChecked={settings.get("review_all_listings") === true} />{t("Check every new listing before it goes live", "Vérifier chaque nouvelle annonce avant sa mise en ligne")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="reviewStores" defaultChecked={settings.get("review_new_stores") === true} />{t("Approve new stores before they can publish", "Approuver les nouvelles boutiques avant qu'elles publient")}</label>
        <label className="flex items-center gap-2">{t("New stores per person per day", "Nouvelles boutiques par personne par jour")}<input name="maxStores" type="number" min={1} max={20} defaultValue={Number(settings.get("max_new_stores_per_day") ?? 3)} className={`${inputClass} w-20`} /></label>
        <button type="submit" className={buttonClass}>{t("Save", "Enregistrer")}</button>
      </form>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("Listings waiting", "Annonces en attente")} ({listings.length})</h2>
        {listings.map((l) => (
          <div key={l.id} className="flex flex-wrap gap-4 rounded-xl border border-line p-3 text-sm">
            {l.photo_paths[0] ? (
              <FitImage src={publicStorageUrl(l.photo_paths[0])} alt="" className="size-24 shrink-0 rounded-lg" />
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p><strong>{l.title}</strong> · {l.categories?.name_en} · {l.organizations?.handle ? <Link href={`/v/${l.organizations.handle}`} className="underline">{l.organizations.display_name}</Link> : l.organizations?.display_name}</p>
              <p className="line-clamp-3 text-zinc-600">{l.description}</p>
              <form action={reviewListingAction} className="flex flex-wrap gap-2">
                <input type="hidden" name="id" value={l.id} />
                <input name="note" placeholder={t("Note for the store (if declining)", "Note pour la boutique (en cas de refus)")} className={inputClass} />
                <button type="submit" name="approve" value="1" className={buttonClass}>{t("Approve", "Approuver")}</button>
                <button type="submit" name="approve" value="0" className="rounded-lg border border-line px-3">{t("Decline", "Refuser")}</button>
              </form>
            </div>
          </div>
        ))}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("New stores waiting", "Nouvelles boutiques en attente")} ({stores.length})</h2>
        {stores.map((s) => (
          <form key={s.id} action={decideStoreAction} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3 text-sm">
            <input type="hidden" name="id" value={s.id} />
            <span className="flex-1"><strong>{s.display_name}</strong> · {s.kind} · {s.created_at.slice(0, 10)} · <Link href={`/admin/stores/${s.id}`} className="underline">{t("Look closer", "Examiner")}</Link></span>
            <input name="note" placeholder={t("Note", "Note")} className={inputClass} />
            <button type="submit" name="approve" value="1" className={buttonClass}>{t("Approve", "Approuver")}</button>
            <button type="submit" name="approve" value="0" className="rounded-lg border border-line px-3">{t("Decline", "Refuser")}</button>
          </form>
        ))}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("Newest “looking for” requests", "Demandes « recherché » les plus récentes")}</h2>
        <p className="text-sm text-zinc-600">{t("Requests go live right away. Take down any that break the rules; the reason is logged.", "Les demandes sont publiées tout de suite. Retirez celles qui enfreignent les règles; la raison est consignée.")}</p>
        {requests.map((q) => (
          <form key={q.id} action={removeRequestAction} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3 text-sm">
            <input type="hidden" name="id" value={q.id} />
            <span className="min-w-0 flex-1"><Link href={`/requests/${q.id}`} className="font-semibold underline">{q.title}</Link> · {q.city} · {q.created_at.slice(0, 10)}
              {q.details ? <span className="block truncate text-zinc-500">{q.details}</span> : null}</span>
            <input name="reason" required minLength={3} placeholder={t("Reason", "Raison")} className={`${inputClass} w-48`} />
            <button className="rounded-lg border border-line px-3 py-2">{t("Take down", "Retirer")}</button>
          </form>
        ))}
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return <main className="mx-auto w-full max-w-5xl px-6 py-10"><Suspense fallback={<p className="text-zinc-500">…</p>}><Approvals searchParams={searchParams} /></Suspense></main>;
}
