import Link from "next/link";
import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { ALL_STAFF_ROLES, requireStaff } from "@/modules/admin/staff";
import { staffDirectory } from "@/modules/admin/staff-directory";
import { SetupProblem } from "../setup-problem";
import { grantAction, revokeAction } from "./actions";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Staff roles", robots: { index: false } };

type SP = Promise<{ notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  granted: ["Role granted.", "Rôle accordé."], revoked: ["Role removed.", "Rôle retiré."], invalid: ["Enter an email and pick a role.", "Entrez un courriel et choisissez un rôle."],
  no_such_account: ["No account with a confirmed email matches. They need to sign up and confirm their email first.", "Aucun compte au courriel confirmé ne correspond. La personne doit d'abord s'inscrire et confirmer son courriel."],
  last_super_admin: ["You can't remove the last super admin.", "Vous ne pouvez pas retirer le dernier super administrateur."], not_authorized: ["Only super admins manage staff roles.", "Seuls les super administrateurs gèrent les rôles du personnel."],
  not_found: ["That person doesn't have that role.", "Cette personne n'a pas ce rôle."], failed: ["That didn't work. Please try again.", "Ça n'a pas fonctionné. Veuillez réessayer."],
};
const WHAT: Record<string, [string, string]> = {
  support: ["Cases, messages, reviews and ratings", "Dossiers, messages, avis et évaluations"], insurance_ops: ["Insurance certificates", "Certificats d'assurance"],
  claims_reviewer: ["Deposit decisions on disputed returns", "Décisions sur les dépôts lors de retours contestés"],
  compliance: ["Reviews, ratings, certificates, audit log", "Avis, évaluations, certificats, journal d'audit"], finance: ["Refunds, deposit capture, payouts", "Remboursements, prélèvement des dépôts, versements"],
  admin: ["Everything except staff roles", "Tout sauf les rôles du personnel"], super_admin: ["Everything, including staff roles", "Tout, y compris les rôles du personnel"],
};
const ROLE_FR: Record<string, string> = { support: "soutien", insurance_ops: "opérations d'assurance", claims_reviewer: "réviseur des réclamations", compliance: "conformité", finance: "finances", admin: "administrateur", super_admin: "super administrateur" };

async function Staff({ searchParams }: { searchParams: SP }) {
  const { user, roles } = await requireStaff("/admin/staff");
  const { fr, t } = await staffT();
  const i = fr ? 1 : 0;
  const roleName = (r: string) => (fr ? ROLE_FR[r] ?? r : r.replace(/_/g, " "));
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!roles.includes("super_admin")) return <p className="text-zinc-600">{t("Only super admins manage staff roles.", "Seuls les super administrateurs gèrent les rôles du personnel.")}</p>;
  const { notice } = await searchParams;
  const people = await staffDirectory(user.id);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Staff roles", "Rôles du personnel")}</h1>
        <p className="text-sm text-zinc-600">{t("Give each person only the roles their work needs. Every change is recorded in the audit log.", "Donnez à chaque personne seulement les rôles dont son travail a besoin. Chaque changement est consigné dans le journal d'audit.")}</p>
      </header>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][i]}</p> : null}
      <form action={grantAction} className="flex flex-wrap items-end gap-3 rounded-xl border border-line p-4 text-sm">
        <label className="flex min-w-60 flex-1 flex-col gap-1 font-medium">{t("Email of their account", "Courriel de son compte")}
          <input name="email" type="email" required className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 font-medium">{t("Role", "Rôle")}
          <select name="role" className={inputClass}>{ALL_STAFF_ROLES.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}</select>
        </label>
        <button type="submit" className={buttonClass}>{t("Grant", "Accorder")}</button>
      </form>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {people.map((p) => (
          <li key={p.profile_id} className="flex flex-col gap-2 p-4 text-sm">
            <p><span className="font-medium">{p.display_name || t("(no name)", "(sans nom)")}</span> <span className="text-zinc-500">{p.email}</span></p>
            <div className="flex flex-wrap gap-2">
              {p.roles.map((r) => (
                <form key={r} action={revokeAction} className="flex items-center gap-1 rounded-full border border-line px-3 py-1">
                  <input type="hidden" name="profileId" value={p.profile_id} />
                  <input type="hidden" name="role" value={r} />
                  <span title={WHAT[r]?.[i]}>{roleName(r)}</span>
                  <button type="submit" aria-label={fr ? `Retirer ${roleName(r)} à ${p.display_name}` : `Remove ${r} from ${p.display_name}`} className="ml-1 text-zinc-500 hover:text-danger">×</button>
                </form>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <dl className="grid gap-2 text-sm text-zinc-600 sm:grid-cols-2">
        {ALL_STAFF_ROLES.map((r) => <div key={r}><dt className="font-medium text-zinc-800">{roleName(r)}</dt><dd>{WHAT[r][i]}</dd></div>)}
      </dl>
    </div>
  );
}

export default function AdminStaffPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Staff searchParams={searchParams} /></Suspense>
    </main>
  );
}
