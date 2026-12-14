import Link from "next/link";
import { Suspense } from "react";
import { createSupabaseAdminClient, serviceKeyProblem } from "@/lib/supabase/admin";
import { SetupProblem } from "../../admin/setup-problem";
import { requireOwner } from "../access";
import { addProspectAction, importProspectsAction, prospectStatusAction, runAgentAction } from "../actions";
import { Notice, timeAgo } from "../bits";

export const metadata = { title: "Outreach list", robots: { index: false } };

type SP = Promise<{ notice?: string; status?: string }>;
function nowMs() { return Date.now(); }

interface Prospect { id: string; name: string; kind: string; city: string | null; website: string | null; email: string | null; consent_basis: string; status: string; notes: string | null; last_contacted_at: string | null; created_at: string }

const KINDS: Record<string, string> = { rental_business: "Rental business", retailer: "Shop", community_group: "Community group", school: "School or team", event_venue: "Event venue", media: "Media", other: "Other" };
const CONSENT: Record<string, string> = {
  conspicuously_published: "Email published for business enquiries", existing_relationship: "We already do business", express_consent: "They asked to hear from us", none: "No consent yet (won't be emailed)",
};
const STATUS: { key: string; label: string; tone: string }[] = [
  { key: "new", label: "New", tone: "bg-accent-soft text-ink" }, { key: "contacted", label: "Contacted", tone: "bg-buy-soft text-buy" },
  { key: "replied", label: "Replied", tone: "bg-want-soft text-want" }, { key: "onboarded", label: "Joined", tone: "bg-kelp/10 text-kelp" },
  { key: "not_interested", label: "Not interested", tone: "bg-fog text-zinc-600" }, { key: "do_not_contact", label: "Do not contact", tone: "bg-red-50 text-red-700" },
];
const field = "h-11 rounded-lg border border-line-strong bg-white px-3 text-[15px]";

async function Outreach({ searchParams }: { searchParams: SP }) {
  await requireOwner("/agents/outreach");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const { notice, status } = await searchParams;
  const { data, error } = await createSupabaseAdminClient().from("outreach_prospects")
    .select("id, name, kind, city, website, email, consent_basis, status, notes, last_contacted_at, created_at").order("created_at", { ascending: false }).limit(500);
  if (error) return <SetupProblem detail={`The growth tables aren't in the database yet (migration 0073). ${error.message}`} />;
  const all = (data ?? []) as Prospect[];
  const shown = status ? all.filter((p) => p.status === status) : all;
  const now = nowMs();
  const count = (k: string) => all.filter((p) => p.status === k).length;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-3xl flex-col gap-2">
          <p className="text-sm"><Link href="/agents" className="text-zinc-600 hover:text-ink hover:underline">AI Growth Team</Link></p>
          <h1 className="text-3xl font-bold tracking-tight">Outreach list</h1>
          <p className="text-zinc-600">Local rental shops, retailers, groups and venues to invite. The Outreach agent drafts a personal email for each one with a consent basis; you send it from your own email and mark it sent.</p>
        </div>
        <form action={runAgentAction}>
          <input type="hidden" name="key" value="growth" /><input type="hidden" name="back" value="/agents/outreach" />
          <button className="press inline-flex h-12 items-center rounded-xl bg-ink px-5 font-semibold text-white hover:bg-zinc-800">Draft invitations now</button>
        </form>
      </header>
      <Notice notice={notice} />

      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" aria-label="Pipeline">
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
          <h2 id="list" className="text-lg font-semibold">{status ? STATUS.find((s) => s.key === status)?.label : "Everyone"} ({shown.length})</h2>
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
                      {p.email ? <span>{p.email}</span> : <span>No email</span>}
                      {p.website ? <span>{p.website}</span> : null}
                      <span>{CONSENT[p.consent_basis]}</span>
                      {p.last_contacted_at ? <span>Contacted {timeAgo(p.last_contacted_at, now)}</span> : null}
                    </p>
                    {p.notes ? <p className="text-sm text-zinc-700">{p.notes}</p> : null}
                    {p.status !== "do_not_contact" ? (
                      <form action={prospectStatusAction} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={p.id} />
                        <label className="sr-only" htmlFor={`st-${p.id}`}>Status</label>
                        <select id={`st-${p.id}`} name="status" defaultValue={p.status} className="h-10 rounded-lg border border-line-strong bg-white px-3 text-sm">
                          {STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                        </select>
                        <button className="press inline-flex h-10 items-center rounded-lg border border-line-strong px-3 text-sm font-semibold hover:border-ink">Update</button>
                      </form>
                    ) : <p className="text-xs text-zinc-500">Asked not to be contacted. They won&apos;t get any drafts, ever.</p>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed border-line-strong bg-white p-6 text-zinc-600">Nobody here yet. Add local rental shops, party suppliers, tool libraries, sports clubs and community groups on the right.</p>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">Add one</h2>
            <form action={addProspectAction} className="flex flex-col gap-3 text-sm">
              <label className="flex flex-col gap-1 font-medium">Name<input name="name" required minLength={2} maxLength={120} className={field} /></label>
              <label className="flex flex-col gap-1 font-medium">Type
                <select name="kind" className={field}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <label className="flex flex-col gap-1 font-medium">Town<input name="city" maxLength={60} className={field} /></label>
              <label className="flex flex-col gap-1 font-medium">Business email<input name="email" type="email" maxLength={200} className={field} /></label>
              <label className="flex flex-col gap-1 font-medium">Website<input name="website" maxLength={200} className={field} /></label>
              <label className="flex flex-col gap-1 font-medium">Why we may email them
                <select name="consent" className={field} defaultValue="conspicuously_published">{Object.entries(CONSENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <label className="flex flex-col gap-1 font-medium">Notes<textarea name="notes" rows={2} maxLength={2000} className="rounded-lg border border-line-strong p-3" /></label>
              <button className="press inline-flex h-11 items-center justify-center rounded-lg bg-ink font-semibold text-white hover:bg-zinc-800">Add to the list</button>
            </form>
          </section>
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-semibold">Paste a list</h2>
            <form action={importProspectsAction} className="flex flex-col gap-3 text-sm">
              <label className="flex flex-col gap-1 font-medium">One per line: name, email, town, type, website
                <textarea name="rows" rows={6} placeholder={"Moncton Party Rentals, hello@example.ca, Moncton, rental_business\nDieppe Soccer Club, info@example.ca, Dieppe, community_group"} className="rounded-lg border border-line-strong p-3 font-mono text-xs" />
              </label>
              <label className="flex flex-col gap-1 font-medium">Why we may email them
                <select name="consent" className={field} defaultValue="conspicuously_published">{Object.entries(CONSENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <button className="press inline-flex h-11 items-center justify-center rounded-lg border border-line-strong font-semibold hover:border-ink">Add these</button>
            </form>
          </section>
          <p className="rounded-2xl bg-fog p-4 text-sm text-zinc-700">
            Canada&apos;s anti-spam law (CASL) allows a business email to a published business address about that business&apos;s work, or to someone you already do business with. Every draft says how to opt out; mark replies like &ldquo;no thanks&rdquo; as <strong>Do not contact</strong>. This is general information, not legal advice.
          </p>
        </aside>
      </div>
    </div>
  );
}

export default function Page(props: { searchParams: SP }) {
  return <main className="w-full"><Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Outreach {...props} /></Suspense></main>;
}
