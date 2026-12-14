import Link from "next/link";
import { growthAgent, KIND_LABEL, type DraftKind } from "@/modules/growth/agents";
import { CopyButton } from "./copy-button";
import { decideDraftAction, publishDraftAction } from "./actions";

export interface Draft {
  id: string; agent_key: string; kind: DraftKind; title: string; body: string; channel: string | null; meta: Record<string, unknown>;
  source: "ai" | "template"; status: "draft" | "approved" | "published" | "done" | "dismissed"; published_ref: string | null; created_at: string;
}
export const DRAFT_COLUMNS = "id, agent_key, kind, title, body, channel, meta, source, status, published_ref, created_at";

const NOTICES: Record<string, string> = {
  saved: "Saved.", approved: "Approved.", dismissed: "Dismissed.", recorded: "Recorded. Nice work.",
  page_saved: "Saved in Site content as an unpublished page. Review the French and publish it there.",
  tip_sent: "Sent. The tip is on that store's dashboard.", team_on: "Your growth team is on. Each agent will prepare drafts every day for you to approve.",
  team_off: "Team paused. Nothing runs until you switch agents back on.", none_on: "No agents are switched on yet.",
  off: "Switch this agent on first.", limit: "That agent reached today's run limit.", queue_full: "That agent has 20 drafts waiting. Approve or dismiss some first.",
  nothing_new: "Nothing new to suggest right now.", failed: "That didn't work. Please try again.", not_found: "That item no longer exists.",
  already_decided: "That draft was already handled.", approve_first: "Approve it first.", not_authorized: "Only admins can do that.",
  too_many_tips: "That store already has five open tips.", contact_details_blocked: "Tips can't contain phone numbers, emails or links to other sites. Edit it first.",
  duplicate: "That email is already on the list.", do_not_contact: "That contact asked not to be contacted. They stay off the list for good.",
  added: "Added to the list.", check: "Check the email address.", not_built: "That agent isn't built.", autonomy_too_high: "That level is above this agent's cap.",
};

export function Notice({ notice }: { notice?: string }) {
  if (!notice) return null;
  let text = NOTICES[notice];
  const made = /^made_(\d+)_(ai|template)$/.exec(notice);
  if (made) text = `${made[1]} new draft${made[1] === "1" ? "" : "s"} ready for you below${made[2] === "template" ? " (built-in writer)" : ""}.`;
  const team = /^team_(\d+)$/.exec(notice);
  if (team) text = `The team prepared ${team[1]} new draft${team[1] === "1" ? "" : "s"}. They're in the approval queue.`;
  const imp = /^imported_(\d+)_of_(\d+)$/.exec(notice);
  if (imp) text = `Added ${imp[1]} of ${imp[2]} lines. Lines with a bad email or an email already on the list were skipped.`;
  if (!text) return null;
  return <p role="status" className="rounded-xl border border-line bg-white p-4 text-[15px] text-ink shadow-card">{text}</p>;
}

export function AgentAvatar({ agentKey, size = "md" }: { agentKey: string; size?: "sm" | "md" | "lg" }) {
  const a = growthAgent(agentKey);
  const s = size === "lg" ? "size-14 text-lg" : size === "sm" ? "size-8 text-xs" : "size-11 text-sm";
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-xl font-bold text-white ${s} ${a?.tone ?? "bg-ink"}`}>{a?.initials ?? "AI"}</span>;
}

export function timeAgo(iso: string, now: number) {
  const m = Math.round((now - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

function mailto(d: Draft) {
  const lines = d.body.split("\n");
  const subject = /^Subject:\s*(.*)$/i.exec(lines[0] ?? "")?.[1] ?? d.title;
  const body = (/^Subject:/i.test(lines[0] ?? "") ? lines.slice(1) : lines).join("\n").replace(/^\n+/, "");
  const to = typeof d.meta?.to === "string" ? d.meta.to : "";
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const ACTION: Partial<Record<DraftKind, string>> = {
  social_post: "I've posted it", seo_page: "Save to Site content", blog_post: "Save to Site content",
  store_tip: "Send to the store", outreach_email: "I've sent it", plan: "Mark done", report: "Mark done", campaign: "Mark done",
};

const btn = "press inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold";
const quiet = `${btn} border border-line-strong bg-white text-ink hover:border-ink`;
const loud = `${btn} bg-ink text-white hover:bg-zinc-800`;

/** One draft with everything the owner can do with it, right there. */
export function DraftCard({ d, back, now, showAgent = true }: { d: Draft; back: string; now: number; showAgent?: boolean }) {
  const a = growthAgent(d.agent_key);
  const open = d.status === "draft" || d.status === "approved";
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {showAgent ? <AgentAvatar agentKey={d.agent_key} size="sm" /> : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            {showAgent ? <Link href={`/agents/${d.agent_key}`} className="hover:text-ink hover:underline">{a?.name ?? d.agent_key}</Link> : null}
            <span className="rounded-full bg-fog px-2 py-0.5 text-ink">{KIND_LABEL[d.kind]}{d.channel ? ` · ${d.channel}` : ""}</span>
            <span className={`rounded-full px-2 py-0.5 ${d.source === "ai" ? "bg-accent-soft text-ink" : "bg-fog"}`}>{d.source === "ai" ? "AI" : "Built-in writer"}</span>
            {d.status !== "draft" ? <span className="rounded-full bg-kelp/10 px-2 py-0.5 text-kelp">{d.status}</span> : null}
          </span>
        </div>
        <time dateTime={d.created_at} className="text-xs text-zinc-500">{timeAgo(d.created_at, now)}</time>
      </header>
      <h3 className="text-lg font-semibold leading-snug text-ink">{d.title}</h3>
      <details className="group/body" open={d.body.length < 420}>
        <summary className="cursor-pointer text-sm font-semibold text-rent">Show the full text</summary>
        <pre className="mt-2 max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-xl bg-fog p-4 font-sans text-[15px] leading-relaxed text-zinc-800">{d.body}</pre>
      </details>
      {d.kind === "outreach_email" && typeof d.meta?.to === "string" ? <p className="text-sm text-zinc-600">To: {d.meta.to}</p> : null}
      {d.published_ref ? <p className="text-sm text-zinc-600">Result: {d.published_ref.startsWith("site_page:") ? <Link href="/admin/content" className="underline">saved in Site content</Link> : d.published_ref.replace(/_/g, " ")}</p> : null}

      {open ? (
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {d.kind === "social_post" || d.kind === "campaign" || d.kind === "report" || d.kind === "plan" ? <CopyButton text={d.body} className={quiet} /> : null}
            {d.kind === "outreach_email" ? <a href={mailto(d)} className={quiet}>Open in my email</a> : null}
            <form action={publishDraftAction}>
              <input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={back} />
              <button type="submit" className={loud}>{d.status === "draft" && !["plan", "report", "campaign"].includes(d.kind) ? `Approve · ${ACTION[d.kind]}` : ACTION[d.kind]}</button>
            </form>
            {d.status === "draft" ? (
              <form action={decideDraftAction}>
                <input type="hidden" name="id" value={d.id} /><input type="hidden" name="status" value="approved" /><input type="hidden" name="back" value={back} />
                <button type="submit" className={quiet}>Approve for later</button>
              </form>
            ) : null}
            <form action={decideDraftAction} className="ml-auto">
              <input type="hidden" name="id" value={d.id} /><input type="hidden" name="status" value="dismissed" /><input type="hidden" name="back" value={back} />
              <button type="submit" className={`${btn} text-zinc-600 hover:bg-fog hover:text-ink`}>Dismiss</button>
            </form>
          </div>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-zinc-600 hover:text-ink">Edit before using</summary>
            <form action={decideDraftAction} className="mt-3 flex flex-col gap-2">
              <input type="hidden" name="id" value={d.id} /><input type="hidden" name="status" value={d.status} /><input type="hidden" name="back" value={back} />
              <label className="flex flex-col gap-1 text-sm font-medium">Title
                <input name="title" defaultValue={d.title} maxLength={200} className="h-11 rounded-lg border border-line-strong bg-white px-3 text-[15px]" />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">Text
                <textarea name="body" defaultValue={d.body} rows={10} maxLength={20000} className="rounded-lg border border-line-strong bg-white p-3 text-[15px] leading-relaxed" />
              </label>
              <button type="submit" className={`${quiet} w-fit`}>Save changes</button>
            </form>
          </details>
        </div>
      ) : null}
    </article>
  );
}
