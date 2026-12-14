import Link from "next/link";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { hasAny, requireStaff } from "@/modules/admin/staff";
import { emailConfig } from "@/modules/notifications/delivery";
import { SetupProblem } from "../setup-problem";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Emails", robots: { index: false } };

const STATUS: Record<string, string> = {
  sent: "bg-emerald-50 text-emerald-900", held: "bg-amber-50 text-amber-900", skipped: "bg-zinc-100 text-zinc-700",
  failed: "bg-red-50 text-red-900", queued: "bg-zinc-100 text-zinc-700",
};
const MODE_TEXT = {
  disabled: ["Email is off. Emails are logged here but not sent. Set RESEND_API_KEY and RESEND_MODE=sandbox to start testing.", "Les courriels sont désactivés. Ils sont consignés ici, mais pas envoyés. Réglez RESEND_API_KEY et RESEND_MODE=sandbox pour commencer les tests."],
  sandbox: ["Test mode: only addresses on EMAIL_TEST_RECIPIENTS get mail (marked “held” otherwise).", "Mode test : seules les adresses de EMAIL_TEST_RECIPIENTS reçoivent du courriel (sinon marqué « retenu »)."],
  production: ["Live: every customer and store gets mail.", "En direct : chaque client et chaque boutique reçoit du courriel."],
} as const;
const STATUS_FR: Record<string, string> = { sent: "envoyé", held: "retenu", skipped: "ignoré", failed: "échoué", queued: "en file" };

async function Log() {
  const { roles } = await requireStaff("/admin/emails");
  const { fr, t } = await staffT();
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  if (!hasAny(roles, ["support", "admin", "super_admin"])) return <p className="text-zinc-600">{t("Your staff role can't see the email log.", "Votre rôle ne permet pas de voir le journal des courriels.")}</p>;
  const { data, error } = await createSupabaseAdminClient().from("email_messages")
    .select("id, template, to_email, subject, status, error, created_at, is_sandbox").order("created_at", { ascending: false }).limit(100);
  if (error) return <SetupProblem detail={error.message} />;
  const cfg = emailConfig();
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm"><Link href="/admin" className="underline">{t("Staff", "Personnel")}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t("Emails", "Courriels")}</h1>
        <p className="text-sm text-zinc-600">{MODE_TEXT[cfg.mode][fr ? 1 : 0]}</p>
      </header>
      {(data ?? []).length === 0 ? <p className="text-zinc-600">{t("No emails yet.", "Aucun courriel pour l'instant.")}</p> : (
        <ul className="flex flex-col gap-2">
          {(data ?? []).map((m) => (
            <li key={m.id as string} className="flex flex-col gap-1 rounded-xl border border-zinc-200 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[m.status as string] ?? ""}`}>{fr ? STATUS_FR[m.status as string] ?? (m.status as string) : (m.status as string)}</span>
                <span className="font-medium text-zinc-900">{m.subject as string}</span>
              </div>
              <p className="text-zinc-600">
                {t("To", "À")} {m.to_email as string} · {new Date(m.created_at as string).toLocaleString(fr ? "fr-CA" : "en-CA", { timeZone: "America/Moncton" })} · {m.template as string}
              </p>
              {m.error ? <p className="text-xs text-zinc-500">{m.error as string}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function EmailsPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><Log /></Suspense>
    </main>
  );
}
