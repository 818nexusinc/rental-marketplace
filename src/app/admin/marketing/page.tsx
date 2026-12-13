import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { EMAIL_TEMPLATES } from "@/modules/notifications/templates";
import { decideFeaturedAction, emailOverrideAction } from "./actions";

export const metadata = { title: "Marketing", robots: { index: false } };
type Featured = { id: string; status: string; starts_on: string; ends_on: string; clicks: number; impressions: number; cpc_cents: number; organizations: { display_name: string }; products: { title: string; share_code: string } };
type Override = { template: string; subject_en: string | null; subject_fr: string | null; intro_en: string | null; intro_fr: string | null };

async function Marketing({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  await requireStaff("/admin/marketing");
  const { notice } = await searchParams;
  const db = await createSupabaseServerClient();
  const [featured, overrides] = await Promise.all([
    db.from("featured_listings").select("id, status, starts_on, ends_on, clicks, impressions, cpc_cents, organizations(display_name), products(title, share_code)").order("created_at", { ascending: false }).limit(60).then((r) => (r.data ?? []) as unknown as Featured[]),
    db.from("email_template_overrides").select("template, subject_en, subject_fr, intro_en, intro_fr").then((r) => (r.data ?? []) as Override[]),
  ]);
  const by = new Map(overrides.map((o) => [o.template, o]));
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">Marketing</h1>
      {notice ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{notice === "saved" ? "Saved." : "Your role can't do that (admins only)."}</p> : null}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Featured spots</h2>
        <p className="text-sm text-zinc-600">Pay-per-click is switched off: the price per click is recorded for reporting, but nothing is charged until the founder turns paid features on.</p>
        <ul className="flex flex-col gap-2">{featured.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
            <span><strong>{f.products?.title}</strong> · {f.organizations?.display_name} · {f.starts_on} → {f.ends_on} · {f.status} · {f.impressions} views · {f.clicks} clicks</span>
            {f.status === "requested" ? (
              <form action={decideFeaturedAction} className="flex flex-wrap gap-2">
                <input type="hidden" name="id" value={f.id} />
                <input name="cpc" type="number" step="0.01" min="0" placeholder="$/click (not charged)" className={`${inputClass} w-40`} />
                <input name="note" placeholder="Note for the store" className={inputClass} />
                <button type="submit" name="approve" value="1" className={buttonClass}>Approve</button>
                <button type="submit" name="approve" value="0" className="rounded-lg border border-line px-3">Decline</button>
              </form>
            ) : null}
          </li>))}</ul>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Email wording</h2>
        <p className="text-sm text-zinc-600">Change an email&apos;s subject or add an opening paragraph. Order facts, links and legal wording stay as built. Leave blank to use the default.</p>
        {EMAIL_TEMPLATES.map((tpl) => { const o = by.get(tpl); return (
          <details key={tpl} className="rounded-xl border border-line p-3 text-sm">
            <summary className="cursor-pointer font-mono">{tpl}{o ? " · customized" : ""}</summary>
            <form action={emailOverrideAction} className="mt-2 grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="template" value={tpl} />
              <input name="subjectEn" defaultValue={o?.subject_en ?? ""} placeholder="Subject (English)" className={inputClass} />
              <input name="subjectFr" defaultValue={o?.subject_fr ?? ""} placeholder="Objet (français)" className={inputClass} />
              <textarea name="introEn" rows={2} defaultValue={o?.intro_en ?? ""} placeholder="Opening paragraph (English)" className={inputClass} />
              <textarea name="introFr" rows={2} defaultValue={o?.intro_fr ?? ""} placeholder="Paragraphe d'ouverture (français)" className={inputClass} />
              <button type="submit" className={`${buttonClass} w-fit`}>Save</button>
            </form>
          </details>); })}
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return <main className="mx-auto w-full max-w-5xl px-6 py-10"><Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Marketing searchParams={searchParams} /></Suspense></main>;
}
