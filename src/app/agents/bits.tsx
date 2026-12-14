import Link from "next/link";
import { agentText, growthAgent, kindLabel, type DraftKind } from "@/modules/growth/agents";
import { CopyButton } from "./copy-button";
import { decideDraftAction, publishDraftAction } from "./actions";

export interface Draft {
  id: string; agent_key: string; kind: DraftKind; title: string; body: string; channel: string | null; meta: Record<string, unknown>;
  source: "ai" | "template"; status: "draft" | "approved" | "published" | "done" | "dismissed"; published_ref: string | null; created_at: string;
}
export const DRAFT_COLUMNS = "id, agent_key, kind, title, body, channel, meta, source, status, published_ref, created_at";

const NOTICES: Record<string, [string, string]> = {
  saved: ["Saved.", "Enregistré."], approved: ["Approved.", "Approuvé."], dismissed: ["Dismissed.", "Écarté."], recorded: ["Recorded. Nice work.", "C'est noté. Beau travail."],
  page_saved: ["Saved in Site content as an unpublished page. Review the French and publish it there.", "Enregistrée dans Contenu du site comme page non publiée. Relisez le français et publiez-la de là."],
  tip_sent: ["Sent. The tip is on that store's dashboard.", "Envoyé. Le conseil est dans le tableau de bord de la boutique."],
  team_on: ["Your growth team is on. Each agent will prepare drafts every day for you to approve.", "Votre équipe de croissance est en marche. Chaque agent préparera des brouillons chaque jour pour votre approbation."],
  team_off: ["Team paused. Nothing runs until you switch agents back on.", "Équipe en pause. Rien ne roule tant que vous ne réactivez pas les agents."],
  none_on: ["No agents are switched on yet.", "Aucun agent n'est activé pour l'instant."],
  off: ["Switch this agent on first.", "Activez d'abord cet agent."], limit: ["That agent reached today's run limit.", "Cet agent a atteint sa limite d'exécutions pour aujourd'hui."],
  queue_full: ["That agent has 20 drafts waiting. Approve or dismiss some first.", "Cet agent a 20 brouillons en attente. Approuvez-en ou écartez-en d'abord."],
  nothing_new: ["Nothing new to suggest right now.", "Rien de nouveau à proposer pour l'instant."], failed: ["That didn't work. Please try again.", "Ça n'a pas fonctionné. Veuillez réessayer."],
  not_found: ["That item no longer exists.", "Cet élément n'existe plus."], already_decided: ["That draft was already handled.", "Ce brouillon a déjà été traité."],
  approve_first: ["Approve it first.", "Approuvez-le d'abord."], not_authorized: ["Only admins can do that.", "Seuls les administrateurs peuvent faire cela."],
  too_many_tips: ["That store already has five open tips.", "Cette boutique a déjà cinq conseils ouverts."],
  contact_details_blocked: ["Tips can't contain phone numbers, emails or links to other sites. Edit it first.", "Les conseils ne peuvent pas contenir de numéros, de courriels ni de liens externes. Modifiez-le d'abord."],
  duplicate: ["That email is already on the list.", "Ce courriel est déjà sur la liste."],
  do_not_contact: ["That contact asked not to be contacted. They stay off the list for good.", "Ce contact a demandé à ne pas être joint. Il reste exclu pour de bon."],
  added: ["Added to the list.", "Ajouté à la liste."], check: ["Check the email address.", "Vérifiez l'adresse courriel."],
  not_built: ["That agent isn't built.", "Cet agent n'est pas encore construit."], autonomy_too_high: ["That level is above this agent's cap.", "Ce niveau dépasse le plafond de cet agent."],
};

export function Notice({ notice, fr = false }: { notice?: string; fr?: boolean }) {
  if (!notice) return null;
  let text = NOTICES[notice]?.[fr ? 1 : 0];
  const made = /^made_(\d+)_(ai|template)$/.exec(notice);
  if (made) text = fr
    ? `${made[1]} nouveau${made[1] === "1" ? "" : "x"} brouillon${made[1] === "1" ? "" : "s"} prêt${made[1] === "1" ? "" : "s"} ci-dessous${made[2] === "template" ? " (rédacteur intégré)" : ""}.`
    : `${made[1]} new draft${made[1] === "1" ? "" : "s"} ready for you below${made[2] === "template" ? " (built-in writer)" : ""}.`;
  const team = /^team_(\d+)$/.exec(notice);
  if (team) text = fr
    ? `L'équipe a préparé ${team[1]} brouillon${team[1] === "1" ? "" : "s"}. Ils sont dans la file d'approbation.`
    : `The team prepared ${team[1]} new draft${team[1] === "1" ? "" : "s"}. They're in the approval queue.`;
  const imp = /^imported_(\d+)_of_(\d+)$/.exec(notice);
  if (imp) text = fr
    ? `${imp[1]} lignes sur ${imp[2]} ajoutées. Les lignes avec un courriel invalide ou déjà sur la liste ont été ignorées.`
    : `Added ${imp[1]} of ${imp[2]} lines. Lines with a bad email or an email already on the list were skipped.`;
  if (!text) return null;
  return <p role="status" className="rounded-xl border border-line bg-white p-4 text-[15px] text-ink shadow-card">{text}</p>;
}

export function AgentAvatar({ agentKey, size = "md" }: { agentKey: string; size?: "sm" | "md" | "lg" }) {
  const a = growthAgent(agentKey);
  const s = size === "lg" ? "size-14 text-lg" : size === "sm" ? "size-8 text-xs" : "size-11 text-sm";
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-xl font-bold text-white ${s} ${a?.tone ?? "bg-ink"}`}>{a?.initials ?? "AI"}</span>;
}

export function timeAgo(iso: string, now: number, fr = false) {
  const m = Math.round((now - new Date(iso).getTime()) / 60000);
  if (m < 1) return fr ? "à l'instant" : "just now";
  if (m < 60) return fr ? `il y a ${m} min` : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return fr ? `il y a ${h} h` : `${h} h ago`;
  return fr ? `il y a ${Math.round(h / 24)} j` : `${Math.round(h / 24)} d ago`;
}

function mailto(d: Draft) {
  const lines = d.body.split("\n");
  const subject = /^Subject:\s*(.*)$/i.exec(lines[0] ?? "")?.[1] ?? d.title;
  const body = (/^Subject:/i.test(lines[0] ?? "") ? lines.slice(1) : lines).join("\n").replace(/^\n+/, "");
  const to = typeof d.meta?.to === "string" ? d.meta.to : "";
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const ACTION: Record<DraftKind, [string, string]> = {
  social_post: ["I've posted it", "Je l'ai publié"], seo_page: ["Save to Site content", "Enregistrer dans Contenu du site"], blog_post: ["Save to Site content", "Enregistrer dans Contenu du site"],
  store_tip: ["Send to the store", "Envoyer à la boutique"], outreach_email: ["I've sent it", "Je l'ai envoyé"], plan: ["Mark done", "Marquer comme fait"], report: ["Mark done", "Marquer comme fait"], campaign: ["Mark done", "Marquer comme fait"],
};
const STATUS_FR: Record<string, string> = { approved: "approuvé", published: "utilisé", done: "fait", dismissed: "écarté", draft: "brouillon" };

const btn = "press inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold";
const quiet = `${btn} border border-line-strong bg-white text-ink hover:border-ink`;
const loud = `${btn} bg-ink text-white hover:bg-zinc-800`;

/** One draft with everything the owner can do with it, right there. */
export function DraftCard({ d, back, now, showAgent = true, fr = false }: { d: Draft; back: string; now: number; showAgent?: boolean; fr?: boolean }) {
  const a = growthAgent(d.agent_key);
  const t = (en: string, f: string) => (fr ? f : en);
  const act = ACTION[d.kind][fr ? 1 : 0];
  const open = d.status === "draft" || d.status === "approved";
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {showAgent ? <AgentAvatar agentKey={d.agent_key} size="sm" /> : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {showAgent ? <Link href={`/agents/${d.agent_key}`} className="hover:text-ink hover:underline">{a ? agentText(a, fr).name : d.agent_key}</Link> : null}
            <span className="rounded-full bg-fog px-2 py-0.5 text-ink">{kindLabel(d.kind, fr)}{d.channel ? ` · ${d.channel}` : ""}</span>
            <span className={`rounded-full px-2 py-0.5 ${d.source === "ai" ? "bg-accent-soft text-ink" : "bg-fog"}`}>{d.source === "ai" ? (fr ? "IA" : "AI") : t("Built-in writer", "Rédacteur intégré")}</span>
            {d.status !== "draft" ? <span className="rounded-full bg-kelp/10 px-2 py-0.5 text-kelp">{fr ? STATUS_FR[d.status] ?? d.status : d.status}</span> : null}
          </span>
        </div>
        <time dateTime={d.created_at} className="text-xs text-zinc-500">{timeAgo(d.created_at, now, fr)}</time>
      </header>
      <h3 className="text-lg font-semibold leading-snug text-ink">{d.title}</h3>
      <details className="group/body" open={d.body.length < 420}>
        <summary className="cursor-pointer text-sm font-semibold text-rent">{t("Show the full text", "Afficher tout le texte")}</summary>
        <pre className="mt-2 max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-xl bg-fog p-4 font-sans text-[15px] leading-relaxed text-zinc-800">{d.body}</pre>
      </details>
      {d.kind === "outreach_email" && typeof d.meta?.to === "string" ? <p className="text-sm text-zinc-600">{t("To", "À")} : {d.meta.to}</p> : null}
      {d.published_ref ? <p className="text-sm text-zinc-600">{t("Result", "Résultat")} : {d.published_ref.startsWith("site_page:") ? <Link href="/admin/content" className="underline">{t("saved in Site content", "enregistré dans Contenu du site")}</Link> : d.published_ref.replace(/_/g, " ")}</p> : null}

      {open ? (
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {d.kind === "social_post" || d.kind === "campaign" || d.kind === "report" || d.kind === "plan" ? <CopyButton text={d.body} className={quiet} label={t("Copy text", "Copier le texte")} done={t("Copied ✓", "Copié ✓")} /> : null}
            {d.kind === "outreach_email" ? <a href={mailto(d)} className={quiet}>{t("Open in my email", "Ouvrir dans mon courriel")}</a> : null}
            <form action={publishDraftAction}>
              <input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={back} />
              <button type="submit" className={loud}>{d.status === "draft" && !["plan", "report", "campaign"].includes(d.kind) ? `${t("Approve", "Approuver")} · ${act}` : act}</button>
            </form>
            {d.status === "draft" ? (
              <form action={decideDraftAction}>
                <input type="hidden" name="id" value={d.id} /><input type="hidden" name="status" value="approved" /><input type="hidden" name="back" value={back} />
                <button type="submit" className={quiet}>{t("Approve for later", "Approuver pour plus tard")}</button>
              </form>
            ) : null}
            <form action={decideDraftAction} className="ml-auto">
              <input type="hidden" name="id" value={d.id} /><input type="hidden" name="status" value="dismissed" /><input type="hidden" name="back" value={back} />
              <button type="submit" className={`${btn} text-zinc-600 hover:bg-fog hover:text-ink`}>{t("Dismiss", "Écarter")}</button>
            </form>
          </div>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-zinc-600 hover:text-ink">{t("Edit before using", "Modifier avant d'utiliser")}</summary>
            <form action={decideDraftAction} className="mt-3 flex flex-col gap-2">
              <input type="hidden" name="id" value={d.id} /><input type="hidden" name="status" value={d.status} /><input type="hidden" name="back" value={back} />
              <label className="flex flex-col gap-1 text-sm font-medium">{t("Title", "Titre")}
                <input name="title" defaultValue={d.title} maxLength={200} className="h-11 rounded-lg border border-line-strong bg-white px-3 text-[15px]" />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">{t("Text", "Texte")}
                <textarea name="body" defaultValue={d.body} rows={10} maxLength={20000} className="rounded-lg border border-line-strong bg-white p-3 text-[15px] leading-relaxed" />
              </label>
              <button type="submit" className={`${quiet} w-fit`}>{t("Save changes", "Enregistrer")}</button>
            </form>
          </details>
        </div>
      ) : null}
    </article>
  );
}
