import Link from "next/link";
import { FormSteps } from "@/components/form-steps";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { formatCad } from "@/modules/sharing/format";
import { SetupProblem } from "../setup-problem";
import { savePolicyAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Corporate insurance", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, [string, string]> = { saved: ["Policy saved.", "Police enregistrée."], invalid: ["Fill in insurer, policy number, coverage and valid dates.", "Remplissez l'assureur, le numéro de police, la couverture et des dates valides."],
  not_authorized: ["Your staff role can't edit the register.", "Votre rôle ne permet pas de modifier le registre."], failed: ["That didn't save.", "L'enregistrement a échoué."] };
const COVERAGE_T: Record<string, [string, string]> = { commercial_general_liability: ["Commercial general liability", "Responsabilité civile générale"], cyber: ["Cyber", "Cyberrisques"],
  errors_omissions: ["Errors and omissions", "Erreurs et omissions"], directors_officers: ["Directors and officers", "Administrateurs et dirigeants"], property: ["Property", "Biens"], crime: ["Crime", "Détournement"], other: ["Other", "Autre"] };

interface Policy { id: string; insurer: string; broker: string | null; policy_number: string; coverage: string; description: string | null; limit_per_occurrence_cents: number | null;
  aggregate_limit_cents: number | null; deductible_cents: number | null; starts_on: string; ends_on: string; covers_platform_users: boolean; notes: string | null }

async function Register({ searchParams }: { searchParams: SP }) {
  const { roles } = await requireStaff("/admin/corporate-insurance");
  const { fr, t } = await staffT();
  const COVERAGE = Object.fromEntries(Object.entries(COVERAGE_T).map(([k, v]) => [k, v[fr ? 1 : 0]]));
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, ["insurance_ops", "compliance", "finance", "admin", "super_admin"])) return <p className="text-zinc-600">{t("Your staff role can't see the insurance register.", "Votre rôle ne permet pas de voir le registre des assurances.")}</p>;
  const { notice } = await searchParams;
  const { data } = await createSupabaseAdminClient().from("corporate_insurance_policies").select("*").order("ends_on", { ascending: false });
  const policies = (data ?? []) as Policy[];
  const today = new Date().toISOString().slice(0, 10);
  const m = (c: number | null) => (c == null ? "—" : formatCad(c, fr ? "fr-CA" : "en-CA"));
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Corporate insurance register", "Registre des assurances de l'entreprise")}</h1>
        <p className="text-sm text-zinc-600">{t("The platform's own policies. Recording a policy here changes nothing customers see: no order is called insured unless a licensed provider confirms cover for that order.", "Les polices de la plateforme elle-même. Inscrire une police ici ne change rien pour les clients : aucune commande n'est dite assurée à moins qu'un fournisseur autorisé ne confirme la couverture pour cette commande.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}
      {policies.length === 0 ? <p className="text-zinc-600">{t("No policies recorded.", "Aucune police inscrite.")}</p> : (
        <ul className="flex flex-col gap-3">
          {policies.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 rounded-xl border border-line p-4 text-sm">
              <p><span className="font-medium">{COVERAGE[p.coverage]}</span> · {p.insurer}{p.broker ? ` ${t("via", "par")} ${p.broker}` : ""} · {p.policy_number} · <span className={p.ends_on < today ? "text-danger" : p.starts_on > today ? "text-warn" : "text-kelp"}>{p.ends_on < today ? t("expired", "échue") : p.starts_on > today ? t("not started", "pas commencée") : t("in force", "en vigueur")}</span></p>
              <p className="text-zinc-600">{p.starts_on} {t("to", "au")} {p.ends_on} · {t("per occurrence", "par sinistre")} {m(p.limit_per_occurrence_cents)} · {t("aggregate", "global")} {m(p.aggregate_limit_cents)} · {t("deductible", "franchise")} {m(p.deductible_cents)}{p.covers_platform_users ? t(" · policy wording says it extends to platform users", " · le libellé de la police l'étend aux utilisateurs de la plateforme") : ""}</p>
              {p.description ? <p>{p.description}</p> : null}
              {p.notes ? <p className="text-zinc-500">{p.notes}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <form action={savePolicyAction} className="text-sm">
        <h2 className="mb-3 text-lg font-semibold">{t("Add a policy", "Ajouter une police")}</h2>
        <FormSteps accent="ink" saveKey="corporate-policy:new" fr={fr}
          steps={[
            { title: t("Policy", "Police"), hint: t("Copy these from the policy declarations page.", "Copiez-les de la page des conditions particulières.") },
            { title: t("Limits and dates", "Limites et dates"), hint: t("In dollars. Leave a limit empty if it doesn't apply.", "En dollars. Laissez une limite vide si elle ne s'applique pas.") },
            { title: t("Coverage notes", "Notes de couverture"), hint: t("Only tick 'extends to platform users' once the broker has confirmed it in writing.", "Cochez « s'étend aux utilisateurs » seulement une fois confirmé par écrit par le courtier.") },
          ]}
          submit={<button type="submit" className={buttonClass}>{t("Save policy", "Enregistrer la police")}</button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-medium">{t("Insurer", "Assureur")}<input name="insurer" required minLength={2} className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Broker (optional)", "Courtier (facultatif)")}<input name="broker" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Policy number", "Numéro de police")}<input name="policy_number" required className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Coverage", "Couverture")}<select name="coverage" className={inputClass}>{Object.entries(COVERAGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-medium">{t("Starts", "Début")}<input name="starts_on" type="date" required className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Ends", "Fin")}<input name="ends_on" type="date" required className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Limit per occurrence, $", "Limite par sinistre, $")}<input name="limit" inputMode="decimal" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Aggregate limit, $", "Limite globale, $")}<input name="aggregate" inputMode="decimal" className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Deductible, $", "Franchise, $")}<input name="deductible" inputMode="decimal" className={inputClass} /></label>
          </div>
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1 font-medium">{t("What it covers", "Ce qu'elle couvre")}<textarea name="description" rows={4} maxLength={1000} className={inputClass} /></label>
            <label className="flex flex-col gap-1 font-medium">{t("Notes", "Notes")}<textarea name="notes" rows={3} maxLength={2000} className={inputClass} /></label>
            <label className="flex items-center gap-2 font-medium"><input type="checkbox" name="covers_platform_users" className="size-4" /> {t("Wording extends to platform users (confirmed with the broker)", "Le libellé s'étend aux utilisateurs de la plateforme (confirmé avec le courtier)")}</label>
          </div>
        </FormSteps>
      </form>
    </div>
  );
}

export default function CorporateInsurancePage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Register searchParams={searchParams} /></Suspense>
    </main>
  );
}
