import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { requireStaff } from "@/modules/admin/staff";
import { staffT } from "@/lib/staff-lang";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { openSupportViewAction, suspendUserAction } from "./actions";

export const metadata = { title: "People and stores", robots: { index: false } };
type SP = Promise<{ q?: string; notice?: string }>;
const NOTICES: Record<string, [string, string]> = {
  saved: ["Saved.", "Enregistré."], not_allowed: ["Your role can't do that.", "Votre rôle ne permet pas cela."], not_yourself: ["You can't suspend your own account.", "Vous ne pouvez pas suspendre votre propre compte."],
  reason_required: ["Give a reason (it's shown to the store).", "Indiquez une raison (elle est montrée à la boutique)."], failed: ["That didn't work.", "Ça n'a pas fonctionné."],
};
type Person = { profile_id: string; display_name: string; email: string; joined: string; suspended: boolean; suspended_reason: string | null; stores: number; orders: number };

async function Users({ searchParams }: { searchParams: SP }) {
  await requireStaff("/admin/users");
  const { fr, t } = await staffT();
  const { q = "", notice } = await searchParams;
  const { data, error } = await (await createSupabaseServerClient()).rpc("admin_find_users", { p_q: q.slice(0, 100) });
  const people = (data ?? []) as Person[];
  const stores = (await createSupabaseAdminClient().from("organizations").select("id, display_name, handle, status, kind, created_at").ilike("display_name", `%${q.replace(/[%_]/g, "")}%`).order("created_at", { ascending: false }).limit(50)).data ?? [];
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t("People and stores", "Personnes et boutiques")}</h1>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice][fr ? 1 : 0]}</p> : null}
      {error ? <p className="rounded-lg bg-warn/10 p-3 text-sm">{t("Your role can't search people (support, compliance or admin).", "Votre rôle ne permet pas de chercher des personnes (soutien, conformité ou administration).")}</p> : null}
      <form className="flex gap-2"><input name="q" defaultValue={q} placeholder={t("Name or email", "Nom ou courriel")} className={inputClass} /><button className={buttonClass}>{t("Search", "Chercher")}</button></form>
      <section className="overflow-x-auto">
        <h2 className="mb-2 text-lg font-semibold">{t("People", "Personnes")}</h2>
        <table className="w-full text-left text-sm">
          <thead className="text-zinc-500"><tr><th className="p-2">{t("Name", "Nom")}</th><th>{t("Email", "Courriel")}</th><th>{t("Joined", "Inscription")}</th><th>{t("Stores", "Boutiques")}</th><th>{t("Orders", "Commandes")}</th><th>{t("Account", "Compte")}</th></tr></thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.profile_id} className="border-t border-line align-top">
                <td className="p-2">{p.display_name}</td><td>{p.email}</td><td>{p.joined}</td><td>{p.stores}</td><td>{p.orders}</td>
                <td className="py-2">
                  <form action={suspendUserAction} className="flex flex-wrap gap-1">
                    <input type="hidden" name="id" value={p.profile_id} /><input type="hidden" name="q" value={q} />
                    {p.suspended ? (
                      <><span className="text-warn">{t("Suspended", "Suspendu")} : {p.suspended_reason ?? t("no reason", "aucune raison")}</span><button name="suspend" value="0" className="rounded border border-line px-2">{t("Restore", "Rétablir")}</button></>
                    ) : (
                      <><input name="reason" required minLength={3} placeholder={t("Reason", "Raison")} className={`${inputClass} w-40`} /><button name="suspend" value="1" className="rounded border border-line px-2">{t("Suspend", "Suspendre")}</button></>
                    )}
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h2 className="mb-2 text-lg font-semibold">{t("Stores", "Boutiques")}</h2>
        <p className="mb-2 text-sm text-zinc-600">{t("Support view is read-only. The store sees who looked, when and why.", "La vue de soutien est en lecture seule. La boutique voit qui a regardé, quand et pourquoi.")}</p>
        <ul className="flex flex-col gap-2 text-sm">
          {stores.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-2">
              <span className="flex-1"><strong>{s.display_name}</strong> · {s.kind} · {s.status}</span>
              <form action={openSupportViewAction} className="flex gap-1">
                <input type="hidden" name="org" value={s.id} />
                <input name="reason" required minLength={5} placeholder={t("Why are you looking?", "Pourquoi regardez-vous?")} className={`${inputClass} w-56`} />
                <button className="rounded border border-line px-2">{t("Open support view", "Ouvrir la vue de soutien")}</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <main className="w-full px-6 py-10"><Suspense fallback={<p className="text-zinc-500">…</p>}><Users searchParams={searchParams} /></Suspense></main>;
}
