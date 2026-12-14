import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { categoryCommissionAction, savePlanAction, saveQuestionAction, setStorePlanAction } from "./actions";
import { staffT, type T } from "@/lib/staff-lang";

export const metadata = { title: "Plans, commission and sign-up", robots: { index: false } };
type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  saved: ["Saved.", "Enregistré."], not_allowed: ["Your role can't do that (admin, or finance for rates).", "Votre rôle ne permet pas cela (administration, ou finances pour les taux)."],
  bad_rate: ["Use a rate between 0 and 30%.", "Utilisez un taux entre 0 et 30 %."],
  options_required: ["A pick-one question needs at least two options, one per line.", "Une question à choix unique doit avoir au moins deux options, une par ligne."], failed: ["That didn't save.", "L'enregistrement a échoué."],
};
type Plan = { id: string; name_en: string; name_fr: string; monthly_price_cents: number; commission_bps: number | null; max_listings: number | null; description_en: string | null; description_fr: string | null; is_active: boolean };
type Question = { id: string; label_en: string; label_fr: string; kind: string; options: string[]; required: boolean; is_active: boolean };

function PlanForm({ p, t }: { p?: Plan; t: T }) {
  return (
    <form action={savePlanAction} className="grid gap-2 rounded-xl border border-line p-3 text-sm sm:grid-cols-4">
      <input type="hidden" name="id" value={p?.id ?? ""} />
      <input name="nameEn" required defaultValue={p?.name_en} placeholder={t("Name (English)", "Nom (anglais)")} className={inputClass} />
      <input name="nameFr" required defaultValue={p?.name_fr} placeholder="Nom (français)" className={inputClass} />
      <label className="flex items-center gap-1">{t("$/month", "$/mois")}<input name="price" type="number" min={0} step="0.01" defaultValue={p ? p.monthly_price_cents / 100 : 0} className={inputClass} /></label>
      <label className="flex items-center gap-1">Commission %<input name="rate" type="number" min={0} max={30} step="0.01" defaultValue={p?.commission_bps != null ? p.commission_bps / 100 : ""} placeholder={t("category rate", "taux de la catégorie")} className={inputClass} /></label>
      <label className="flex items-center gap-1">{t("Max listings", "Annonces max.")}<input name="max" type="number" min={1} defaultValue={p?.max_listings ?? ""} placeholder={t("no limit", "aucune limite")} className={inputClass} /></label>
      <input name="descEn" defaultValue={p?.description_en ?? ""} placeholder={t("What's included (English)", "Ce qui est inclus (anglais)")} className={inputClass} />
      <input name="descFr" defaultValue={p?.description_fr ?? ""} placeholder="Inclus (français)" className={inputClass} />
      <span className="flex items-center gap-3"><label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={p?.is_active ?? true} />{t("Offered", "Offert")}</label><button className={buttonClass}>{p ? t("Save", "Enregistrer") : t("Add plan", "Ajouter le forfait")}</button></span>
    </form>
  );
}

function QuestionForm({ q, t }: { q?: Question; t: T }) {
  return (
    <form action={saveQuestionAction} className="grid gap-2 rounded-xl border border-line p-3 text-sm sm:grid-cols-3">
      <input type="hidden" name="id" value={q?.id ?? ""} />
      <input name="labelEn" required minLength={3} defaultValue={q?.label_en} placeholder={t("Question (English)", "Question (anglais)")} className={inputClass} />
      <input name="labelFr" required minLength={3} defaultValue={q?.label_fr} placeholder="Question (français)" className={inputClass} />
      <select name="kind" defaultValue={q?.kind ?? "text"} className={inputClass}><option value="text">{t("Short answer", "Réponse courte")}</option><option value="select">{t("Pick one", "Choix unique")}</option><option value="checkbox">{t("Yes / no", "Oui / non")}</option></select>
      <textarea name="options" defaultValue={q?.options.join("\n")} placeholder={t("Options for pick-one, one per line", "Options du choix unique, une par ligne")} className={`${inputClass} sm:col-span-2`} rows={2} />
      <span className="flex items-center gap-3">
        <label className="flex items-center gap-1"><input type="checkbox" name="required" defaultChecked={q?.required} />{t("Required", "Obligatoire")}</label>
        <label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={q?.is_active ?? true} />{t("Asked", "Posée")}</label>
        <button className={buttonClass}>{q ? t("Save", "Enregistrer") : t("Add", "Ajouter")}</button>
      </span>
    </form>
  );
}

async function Plans({ searchParams }: { searchParams: SP }) {
  await requireStaff("/admin/plans");
  const { fr, t } = await staffT();
  const { notice } = await searchParams;
  const db = createSupabaseAdminClient();
  const [plans, cats, questions, stores] = await Promise.all([
    db.from("store_plans").select("*").order("sort").then((r) => (r.data ?? []) as Plan[]),
    db.from("categories").select("slug, name_en, name_fr, commission_bps").order("sort_order").then((r) => r.data ?? []),
    db.from("signup_questions").select("*").order("sort").then((r) => (r.data ?? []) as Question[]),
    db.from("organizations").select("id, display_name, plan_id").order("display_name").limit(200).then((r) => r.data ?? []),
  ]);
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">{t("Plans, commission and sign-up", "Forfaits, commission et inscription")}</h1>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("Store plans", "Forfaits des boutiques")}</h2>
        <p className="rounded-lg bg-warn/10 p-3 text-sm">{t("Billing is off. Plans set each store's commission rate and listing limit, but no store is charged a monthly price until the founder approves billing and connects the payment account.", "La facturation est désactivée. Les forfaits fixent le taux de commission et la limite d'annonces de chaque boutique, mais aucune boutique ne paie de prix mensuel tant que le fondateur n'approuve pas la facturation et ne branche pas le compte de paiement.")}</p>
        {plans.map((p) => <PlanForm key={p.id} p={p} t={t} />)}
        <PlanForm t={t} />
        {plans.length ? (
          <form action={setStorePlanAction} className="flex flex-wrap gap-2 text-sm">
            <select name="org" className={inputClass}>{stores.map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}</select>
            <select name="plan" className={inputClass}><option value="">{t("No plan (category rate)", "Aucun forfait (taux de la catégorie)")}</option>{plans.map((p) => <option key={p.id} value={p.id}>{fr ? p.name_fr : p.name_en}</option>)}</select>
            <button className={buttonClass}>{t("Put store on plan", "Mettre la boutique sur ce forfait")}</button>
          </form>
        ) : null}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t("Commission by category", "Commission par catégorie")}</h2>
        <p className="text-sm text-zinc-600">{t("Used when the store has no plan rate. Applies to new orders only; existing orders keep the rate they were placed at.", "Utilisé quand la boutique n'a pas de taux de forfait. S'applique aux nouvelles commandes seulement; les commandes existantes gardent leur taux.")}</p>
        {cats.map((c) => (
          <form key={c.slug} action={categoryCommissionAction} className="flex items-center gap-2 text-sm">
            <input type="hidden" name="slug" value={c.slug} />
            <span className="w-56">{fr ? (c as { name_fr?: string }).name_fr ?? c.name_en : c.name_en}</span>
            <input name="rate" type="number" min={0} max={30} step="0.01" defaultValue={c.commission_bps / 100} className={`${inputClass} w-24`} />%
            <button className="rounded border border-line px-2">{t("Save", "Enregistrer")}</button>
          </form>
        ))}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("Store sign-up questions", "Questions d'inscription des boutiques")}</h2>
        <p className="text-sm text-zinc-600">{t("Asked in store settings. Answers can't contain phone numbers, emails or links.", "Posées dans les réglages de la boutique. Les réponses ne peuvent pas contenir de numéros, de courriels ni de liens.")}</p>
        {questions.map((q) => <QuestionForm key={q.id} q={q} t={t} />)}
        <QuestionForm t={t} />
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="w-full px-6 py-10"><Suspense fallback={<p className="text-zinc-500">…</p>}><Plans searchParams={searchParams} /></Suspense></main>;
}
