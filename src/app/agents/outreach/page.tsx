import Link from "next/link";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { SetupProblem } from "../../admin/setup-problem";
import { requireOwner } from "../access";
import { addProspectAction, importProspectsAction, prospectStatusAction, runAgentAction } from "../actions";
import { Notice, timeAgo } from "../bits";
import { staffT } from "@/lib/staff-lang";

export const metadata = { title: "Outreach list", robots: { index: false } };

type SP = Promise<{ notice?: string; status?: string }>;
function nowMs() { return Date.now(); }

interface Prospect { id: string; name: string; kind: string; city: string | null; website: string | null; email: string | null; consent_basis: string; status: string; notes: string | null; last_contacted_at: string | null; created_at: string }

const KINDS_T: Record<string, [string, string]> = {
  rental_business: ["Rental business", "Entreprise de location"], retailer: ["Shop", "Commerce"], community_group: ["Community group", "Groupe communautaire"],
  school: ["School or team", "École ou équipe"], event_venue: ["Event venue", "Salle d'événements"], media: ["Media", "Médias"], other: ["Other", "Autre"],
};
const CONSENT_T: Record<string, [string, string]> = {
  conspicuously_published: ["Email published for business enquiries", "Courriel publié pour les demandes d'affaires"],
  existing_relationship: ["We already do business", "Nous faisons déjà affaire ensemble"],
  express_consent: ["They asked to hear from us", "Ils ont demandé à être joints"],
  none: ["No consent yet (won't be emailed)", "Pas encore de consentement (ne sera pas joint)"],
};
const STATUS_T: { key: string; label: [string, string]; tone: string }[] = [
  { key: "new", label: ["New", "Nouveau"], tone: "bg-accent-soft text-ink" }, { key: "contacted", label: ["Contacted", "Contacté"], tone: "bg-buy-soft text-buy" },
  { key: "replied", label: ["Replied", "A répondu"], tone: "bg-want-soft text-want" }, { key: "onboarded", label: ["Joined", "Inscrit"], tone: "bg-kelp/10 text-kelp" },
  { key: "not_interested", label: ["Not interested", "Pas intéressé"], tone: "bg-fog text-zinc-600" }, { key: "do_not_contact", label: ["Do not contact", "Ne pas contacter"], tone: "bg-red-50 text-red-700" },
];
const field = "h-11 rounded-lg border border-line-strong bg-white px-3 text-[15px]";

async function Outreach({ searchParams }: { searchParams: SP }) {
  await requireOwner("/agents/outreach");
  const { fr, t } = await staffT();
  const i = fr ? 1 : 0;
  const KINDS = Object.fromEntries(Object.entries(KINDS_T).map(([k, v]) => [k, v[i]]));
  const CONSENT = Object.fromEntries(Object.entries(CONSENT_T).map(([k, v]) => [k, v[i]]));
  const STATUS = STATUS_T.map((x) => ({ ...x, label: x.label[i] }));
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const { notice, status } = await searchParams;
  const { data, error } = await createSupabaseAdminClient().from("outreach_prospects")
    .select("id, name, kind, city, website, email, consent_basis, status, notes, last_contacted_at, created_at").order("created_at", { ascending: false }).limit(500);
  if (error) return <SetupProblem detail={`${t("The growth tables aren't in the database yet (migration 0073).", "Les tables de croissance ne sont pas encore dans la base de données (migration 0073).")} ${error.message}`} />;
  const all = (data ?? []) as Prospect[];
  const shown = status ? all.filter((p) => p.status === status) : all;
  const now = nowMs();
  const count = (k: string) => all.filter((p) => p.status === k).length;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-3xl flex-col gap-2">
          <p className="text-sm"><Link href="/agents" className="text-zinc-600 hover:text-ink hover:underline">{t("AI Growth Team", "Équipe de croissance IA")}</Link></p>
          <h1 className="text-3xl font-bold tracking-tight">{t("Outreach list", "Liste de démarchage")}</h1>
          <p className="text-zinc-600">{t("Local rental shops, retailers, groups and venues to invite. The Outreach agent drafts a personal email for each one with a consent basis; you send it from your own email and mark it sent.", "Boutiques de location, commerces, groupes et salles de la région à inviter. L'agent de démarchage rédige un courriel personnel pour chacun qui a un motif de consentement; vous l'envoyez de votre propre courriel et le marquez comme envoyé.")}</p>
        </div>
        <form action={runAgentAction}>
          <input type="hidden" name="key" value="growth" /><input type="hidden" name="back" value="/agents/outreach" />
          <button className="press inline-flex h-12 items-center rounded-xl bg-ink px-5 font-semibold text-white hover:bg-zinc-800">{t("Draft invitations now", "Rédiger les invitations")}</button>
        </form>
      </header>
      <Notice notice={notice} fr={fr} />

      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" aria-label={t("Pipeline", "Suivi")}>
        {STATUS.map((s) => (
          <li key={s.key}>
            <Link href={status === s.key ? "/agents/outreach" : `/agents/outreach?status=${s.key}`} aria-current={status === s.key ? "true" : undefined}
              className={`flex flex-col rounded-2xl border bg-white p-4 hover:border-ink ${status === s.key ? "border-ink" : "border-line"}`}>
              <span className="text-sm text-zinc-600">{s.label}</span>
              <span className="text-2xl font-bold">{count(s.key)}</span>
            </Link>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-labelledby="list" className="flex min-w-0 flex-col gap-3">
          <h2 id="list" className="text-lg font-semibold">{status ? STATUS.find((s) => s.key === status)?.label : t("Everyone", "Tout le monde")} ({shown.length})</h2>
          {shown.length ? (
            <ul className="flex flex-col gap-3">
              {shown.map((p) => {
                const st = STATUS.find((s) => s.key === p.status)!;
                return (
                  <li key={p.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{p.name}</span>
                      <span className="text-sm text-zinc-600">{KINDS[p.kind] ?? p.kind}{p.city ? ` · ${p.city}` : ""}</span>
                      <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold ${st.tone}`}>{st.label}</span>
                    </div>
                    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-600">
                      {p.email ? <span>{p.email}</span> : <span>{t("No email", "Aucun courriel")}</span>}
                      {p.website ? <span>{p.website}</span> : null}
                      <span>{CONSENT[p.consent_basis]}</span>
                      {p.last_contacted_at ? <span>{t("Contacted", "Contacté")} {timeAgo(p.last_contacted_at, now, fr)}</span> : null}
                    </p>
                    {p.notes ? <p className="text-sm text-zinc-700">{p.notes}</p> : null}
                    {p.status !== "do_not_contact" ? (
                      <form action={prospectStatusAction} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={p.id} />
                        <label className="sr-only" htmlFor={`st-${p.id}`}>{t("Status", "État")}</label>
                        <select id={`st-${p.id}`} name="status" defaultValue={p.status} className="h-10 rounded-lg border border-line-strong bg-white px-3 text-sm">
                          {STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                        </select>
                        <button className="press inline-flex h-10 items-center rounded-lg border border-line-strong px-3 text-sm font-semibold hover:border-ink">{t("Update", "Mettre à jour")}</button>
                      </form>
                    ) : <p className="text-xs text-zinc-500">{t("Asked not to be contacted. They won't get any drafts, ever.", "A demandé à ne pas être joint. Aucun brouillon ne lui sera jamais destiné.")}</p>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed border-line-strong bg-white p-6 text-zinc-600">{t("Nobody here yet. Add local rental shops, party suppliers, tool libraries, sports clubs and community groups on the right.", "Personne ici pour l'instant. Ajoutez à droite des boutiques de location, des fournisseurs de fêtes, des outilthèques, des clubs sportifs et des groupes communautaires.")}</p>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">{t("Add one", "Ajouter un contact")}</h2>
            <form action={addProspectAction} className="flex flex-col gap-3 text-sm">
              <label className="flex flex-col gap-1 font-medium">{t("Name", "Nom")}<input name="name" required minLength={2} maxLength={120} className={field} /></label>
              <label className="flex flex-col gap-1 font-medium">{t("Type", "Type")}
                <select name="kind" className={field}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <label className="flex flex-col gap-1 font-medium">{t("Town", "Ville")}<input name="city" maxLength={60} className={field} /></label>
              <label className="flex flex-col gap-1 font-medium">{t("Business email", "Courriel d'affaires")}<input name="email" type="email" maxLength={200} className={field} /></label>
              <label className="flex flex-col gap-1 font-medium">{t("Website", "Site Web")}<input name="website" maxLength={200} className={field} /></label>
              <label className="flex flex-col gap-1 font-medium">{t("Why we may email them", "Pourquoi nous pouvons leur écrire")}
                <select name="consent" className={field} defaultValue="conspicuously_published">{Object.entries(CONSENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <label className="flex flex-col gap-1 font-medium">{t("Notes", "Notes")}<textarea name="notes" rows={2} maxLength={2000} className="rounded-lg border border-line-strong p-3" /></label>
              <button className="press inline-flex h-11 items-center justify-center rounded-lg bg-ink font-semibold text-white hover:bg-zinc-800">{t("Add to the list", "Ajouter à la liste")}</button>
            </form>
          </section>
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">{t("Paste a list", "Coller une liste")}</h2>
            <form action={importProspectsAction} className="flex flex-col gap-3 text-sm">
              <label className="flex flex-col gap-1 font-medium">{t("One per line: name, email, town, type, website", "Un par ligne : nom, courriel, ville, type, site Web")}
                <textarea name="rows" rows={6} placeholder={"Moncton Party Rentals, hello@example.ca, Moncton, rental_business\nDieppe Soccer Club, info@example.ca, Dieppe, community_group"} className="rounded-lg border border-line-strong p-3 font-mono text-xs" />
              </label>
              <label className="flex flex-col gap-1 font-medium">{t("Why we may email them", "Pourquoi nous pouvons leur écrire")}
                <select name="consent" className={field} defaultValue="conspicuously_published">{Object.entries(CONSENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <button className="press inline-flex h-11 items-center justify-center rounded-lg border border-line-strong font-semibold hover:border-ink">{t("Add these", "Ajouter ces contacts")}</button>
            </form>
          </section>
          <p className="rounded-2xl bg-fog p-4 text-sm text-zinc-700">
            {t("Canada's anti-spam law (CASL) allows a business email to a published business address about that business's work, or to someone you already do business with. Every draft says how to opt out; mark replies like “no thanks” as", "La Loi canadienne anti-pourriel (LCAP) permet un courriel d'affaires à une adresse publiée pour les affaires, au sujet du travail de cette entreprise, ou à quelqu'un avec qui vous faites déjà affaire. Chaque brouillon explique comment se désabonner; marquez les réponses comme « non merci » comme")} <strong>{t("Do not contact", "Ne pas contacter")}</strong>. {t("This is general information, not legal advice.", "Il s'agit d'information générale, pas d'un avis juridique.")}
          </p>
        </aside>
      </div>
    </div>
  );
}

export default function Page(props: { searchParams: SP }) {
  return <main className="w-full"><Suspense fallback={<p className="text-zinc-500">…</p>}><Outreach {...props} /></Suspense></main>;
}
