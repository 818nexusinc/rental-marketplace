import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireStaff } from "@/modules/admin/staff";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { categoryCommissionAction, savePlanAction, saveQuestionAction, setStorePlanAction } from "./actions";

export const metadata = { title: "Plans, commission and sign-up", robots: { index: false } };
type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, string> = {
  saved: "Saved.", not_allowed: "Your role can't do that (admin, or finance for rates).", bad_rate: "Use a rate between 0 and 30%.",
  options_required: "A pick-one question needs at least two options, one per line.", failed: "That didn't save.",
};
type Plan = { id: string; name_en: string; name_fr: string; monthly_price_cents: number; commission_bps: number | null; max_listings: number | null; description_en: string | null; description_fr: string | null; is_active: boolean };
type Question = { id: string; label_en: string; label_fr: string; kind: string; options: string[]; required: boolean; is_active: boolean };

function PlanForm({ p }: { p?: Plan }) {
  return (
    <form action={savePlanAction} className="grid gap-2 rounded-xl border border-line p-3 text-sm sm:grid-cols-4">
      <input type="hidden" name="id" value={p?.id ?? ""} />
      <input name="nameEn" required defaultValue={p?.name_en} placeholder="Name (English)" className={inputClass} />
      <input name="nameFr" required defaultValue={p?.name_fr} placeholder="Nom (français)" className={inputClass} />
      <label className="flex items-center gap-1">$/month<input name="price" type="number" min={0} step="0.01" defaultValue={p ? p.monthly_price_cents / 100 : 0} className={inputClass} /></label>
      <label className="flex items-center gap-1">Commission %<input name="rate" type="number" min={0} max={30} step="0.01" defaultValue={p?.commission_bps != null ? p.commission_bps / 100 : ""} placeholder="category rate" className={inputClass} /></label>
      <label className="flex items-center gap-1">Max listings<input name="max" type="number" min={1} defaultValue={p?.max_listings ?? ""} placeholder="no limit" className={inputClass} /></label>
      <input name="descEn" defaultValue={p?.description_en ?? ""} placeholder="What's included (English)" className={inputClass} />
      <input name="descFr" defaultValue={p?.description_fr ?? ""} placeholder="Inclus (français)" className={inputClass} />
      <span className="flex items-center gap-3"><label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={p?.is_active ?? true} />Offered</label><button className={buttonClass}>{p ? "Save" : "Add plan"}</button></span>
    </form>
  );
}

function QuestionForm({ q }: { q?: Question }) {
  return (
    <form action={saveQuestionAction} className="grid gap-2 rounded-xl border border-line p-3 text-sm sm:grid-cols-3">
      <input type="hidden" name="id" value={q?.id ?? ""} />
      <input name="labelEn" required minLength={3} defaultValue={q?.label_en} placeholder="Question (English)" className={inputClass} />
      <input name="labelFr" required minLength={3} defaultValue={q?.label_fr} placeholder="Question (français)" className={inputClass} />
      <select name="kind" defaultValue={q?.kind ?? "text"} className={inputClass}><option value="text">Short answer</option><option value="select">Pick one</option><option value="checkbox">Yes / no</option></select>
      <textarea name="options" defaultValue={q?.options.join("\n")} placeholder="Options for pick-one, one per line" className={`${inputClass} sm:col-span-2`} rows={2} />
      <span className="flex items-center gap-3">
        <label className="flex items-center gap-1"><input type="checkbox" name="required" defaultChecked={q?.required} />Required</label>
        <label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={q?.is_active ?? true} />Asked</label>
        <button className={buttonClass}>{q ? "Save" : "Add"}</button>
      </span>
    </form>
  );
}

async function Plans({ searchParams }: { searchParams: SP }) {
  await requireStaff("/admin/plans");
  const { notice } = await searchParams;
  const db = createSupabaseAdminClient();
  const [plans, cats, questions, stores] = await Promise.all([
    db.from("store_plans").select("*").order("sort").then((r) => (r.data ?? []) as Plan[]),
    db.from("categories").select("slug, name_en, commission_bps").order("sort_order").then((r) => r.data ?? []),
    db.from("signup_questions").select("*").order("sort").then((r) => (r.data ?? []) as Question[]),
    db.from("organizations").select("id, display_name, plan_id").order("display_name").limit(200).then((r) => r.data ?? []),
  ]);
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl font-semibold tracking-tight">Plans, commission and sign-up</h1>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice]}</p> : null}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Store plans</h2>
        <p className="rounded-lg bg-warn/10 p-3 text-sm">Billing is off. Plans set each store&apos;s commission rate and listing limit, but no store is charged a monthly price until the founder approves billing and connects the payment account.</p>
        {plans.map((p) => <PlanForm key={p.id} p={p} />)}
        <PlanForm />
        {plans.length ? (
          <form action={setStorePlanAction} className="flex flex-wrap gap-2 text-sm">
            <select name="org" className={inputClass}>{stores.map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}</select>
            <select name="plan" className={inputClass}><option value="">No plan (category rate)</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name_en}</option>)}</select>
            <button className={buttonClass}>Put store on plan</button>
          </form>
        ) : null}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Commission by category</h2>
        <p className="text-sm text-zinc-600">Used when the store has no plan rate. Applies to new orders only; existing orders keep the rate they were placed at.</p>
        {cats.map((c) => (
          <form key={c.slug} action={categoryCommissionAction} className="flex items-center gap-2 text-sm">
            <input type="hidden" name="slug" value={c.slug} />
            <span className="w-56">{c.name_en}</span>
            <input name="rate" type="number" min={0} max={30} step="0.01" defaultValue={c.commission_bps / 100} className={`${inputClass} w-24`} />%
            <button className="rounded border border-line px-2">Save</button>
          </form>
        ))}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Store sign-up questions</h2>
        <p className="text-sm text-zinc-600">Asked in store settings. Answers can&apos;t contain phone numbers, emails or links.</p>
        {questions.map((q) => <QuestionForm key={q.id} q={q} />)}
        <QuestionForm />
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="w-full px-6 py-10"><Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Plans searchParams={searchParams} /></Suspense></main>;
}
