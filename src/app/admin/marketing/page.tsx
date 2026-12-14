import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { EMAIL_TEMPLATES } from "@/modules/notifications/templates";
import { decideFeaturedAction, emailOverrideAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Marketing", robots: { index: false } };
type Featured = { id: string; status: string; starts_on: string; ends_on: string; clicks: number; impressions: number; cpc_cents: number; organizations: { display_name: string }; products: { title: string; share_code: string } };
type Override = { template: string; subject_en: string | null; subject_fr: string | null; intro_en: string | null; intro_fr: string | null };

async function Marketing({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  await requireStaff("/admin/marketing");
  const { t } = await staffT();
  const { notice } = await searchParams;
  const db = await createSupabaseServerClient();
  const [featured, overrides] = await Promise.all([
    db.from("featured_listings").select("id, status, starts_on, ends_on, clicks, impressions, cpc_cents, organizations(display_name), products(title, share_code)").order("created_at", { ascending: false }).limit(60).then((r) => (r.data ?? []) as unknown as Featured[]),
    db.from("email_template_overrides").select("template, subject_en, subject_fr, intro_en, intro_fr").then((r) => (r.data ?? []) as Override[]),
  ]);
  const by = new Map(overrides.map((o) => [o.template, o]));
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">{t("Marketing", "Marketing")}</h1>
      {notice ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{notice === "saved" ? t("Saved.", "Enregistré.") : t("Your role can't do that (admins only).", "Votre rôle ne permet pas cela (administrateurs seulement).")}</p> : null}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("Featured spots", "Places en vedette")}</h2>
        <p className="text-sm text-zinc-600">{t("Pay-per-click is switched off: the price per click is recorded for reporting, but nothing is charged until the founder turns paid features on.", "Le paiement au clic est désactivé : le prix par clic est consigné pour les rapports, mais rien n'est facturé tant que le fondateur n'active pas les fonctions payantes.")}</p>
        <ul className="flex flex-col gap-2">{featured.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
            <span><strong>{f.products?.title}</strong> · {f.organizations?.display_name} · {f.starts_on} → {f.ends_on} · {f.status} · {f.impressions} {t("views", "vues")} · {f.clicks} {t("clicks", "clics")}</span>
            {f.status === "requested" ? (
              <form action={decideFeaturedAction} className="flex flex-wrap gap-2">
                <input type="hidden" name="id" value={f.id} />
                <input name="cpc" type="number" step="0.01" min="0" placeholder={t("$/click (not charged)", "$/clic (non facturé)")} className={`${inputClass} w-40`} />
                <input name="note" placeholder={t("Note for the store", "Note pour la boutique")} className={inputClass} />
                <button type="submit" name="approve" value="1" className={buttonClass}>{t("Approve", "Approuver")}</button>
                <button type="submit" name="approve" value="0" className="rounded-lg border border-line px-3">{t("Decline", "Refuser")}</button>
              </form>
            ) : null}
          </li>))}</ul>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("Email wording", "Texte des courriels")}</h2>
        <p className="text-sm text-zinc-600">{t("Change an email's subject or add an opening paragraph. Order facts, links and legal wording stay as built. Leave blank to use the default.", "Changez l'objet d'un courriel ou ajoutez un paragraphe d'ouverture. Les détails de commande, les liens et le texte juridique restent tels quels. Laissez vide pour garder le texte par défaut.")}</p>
        {EMAIL_TEMPLATES.map((tpl) => { const o = by.get(tpl); return (
          <details key={tpl} className="rounded-xl border border-line p-3 text-sm">
            <summary className="cursor-pointer font-mono">{tpl}{o ? t(" · customized", " · personnalisé") : ""}</summary>
            <form action={emailOverrideAction} className="mt-2 grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="template" value={tpl} />
              <input name="subjectEn" defaultValue={o?.subject_en ?? ""} placeholder={t("Subject (English)", "Objet (anglais)")} className={inputClass} />
              <input name="subjectFr" defaultValue={o?.subject_fr ?? ""} placeholder="Objet (français)" className={inputClass} />
              <textarea name="introEn" rows={2} defaultValue={o?.intro_en ?? ""} placeholder={t("Opening paragraph (English)", "Paragraphe d'ouverture (anglais)")} className={inputClass} />
              <textarea name="introFr" rows={2} defaultValue={o?.intro_fr ?? ""} placeholder="Paragraphe d'ouverture (français)" className={inputClass} />
              <button type="submit" className={`${buttonClass} w-fit`}>{t("Save", "Enregistrer")}</button>
            </form>
          </details>); })}
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return <main className="mx-auto w-full max-w-5xl px-6 py-10"><Suspense fallback={<p className="text-zinc-500">…</p>}><Marketing searchParams={searchParams} /></Suspense></main>;
}
