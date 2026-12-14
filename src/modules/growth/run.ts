import "server-only";
import { z } from "zod";
import { siteUrl } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { aiProviderOn, runAgent } from "@/modules/ai/runner";
import { searchListings } from "@/modules/catalogue/browse";
import { parseBrowseFilters } from "@/modules/catalogue/filters";
import { latestRequests } from "@/modules/requests/service";
import { growthAgent, QUEUE_CAP, TEAM_ORDER, type DraftKind, type GrowthAgentKey } from "./agents";
import { TEMPLATES, teamAssignments, type CtxListing, type CtxProspect, type CtxStore, type DraftInput, type GrowthContext, type Metrics, type Priority, type TeamBrief } from "./templates";

const DAY = 864e5;
const daysSince = (iso: string | null, now: number) => (iso ? Math.floor((now - new Date(iso).getTime()) / DAY) : null);

/** Everything the agents read: real numbers, listings, requests, stores and the outreach list. */
export async function gatherContext(staffId: string | null, now = Date.now()): Promise<GrowthContext> {
  const db = createSupabaseAdminClient();
  const since30 = new Date(now - 30 * DAY).toISOString();
  const since7 = new Date(now - 7 * DAY).toISOString();
  const [metrics, listings, requests, orgs, products, shares, sales, prospects, pending, plan, recent] = await Promise.all([
    db.rpc("growth_metrics", { p_staff: staffId, p_days: 7 }),
    searchListings(parseBrowseFilters({})).catch(() => ({ items: [], total: 0 })),
    latestRequests(20).catch(() => []),
    db.from("organizations").select("id, display_name, handle, payouts_enabled, created_at").eq("status", "active").eq("is_demo", false).order("created_at", { ascending: false }).limit(60),
    db.from("products").select("organization_id, photo_paths").eq("status", "published").eq("is_demo", false).limit(2000),
    db.from("share_events").select("organization_id").eq("event", "share_clicked").gte("occurred_at", since30).limit(5000),
    db.from("vendor_orders").select("organization_id").gte("created_at", since30).limit(5000),
    db.from("outreach_prospects").select("id, name, kind, city, email, consent_basis, status, last_contacted_at").order("created_at", { ascending: false }).limit(200),
    db.from("growth_drafts").select("agent_key").eq("status", "draft").limit(1000),
    db.from("growth_drafts").select("meta").eq("kind", "plan").gte("created_at", since7).order("created_at", { ascending: false }).limit(1),
    db.from("growth_drafts").select("agent_key, kind, title, status, published_ref").in("status", ["approved", "published", "done"]).gte("created_at", since7).order("created_at", { ascending: false }).limit(30),
  ]);
  if (metrics.error) throw new Error(`growth metrics: ${metrics.error.message}`);

  const count = (rows: { organization_id: string | null }[] | null) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) if (r.organization_id) m.set(r.organization_id, (m.get(r.organization_id) ?? 0) + 1);
    return m;
  };
  const listed = count(products.data as { organization_id: string }[] | null);
  const onePhoto = count(((products.data ?? []) as { organization_id: string; photo_paths: string[] }[]).filter((p) => (p.photo_paths?.length ?? 0) < 2));
  const shared = count(shares.data as { organization_id: string | null }[] | null);
  const sold = count(sales.data as { organization_id: string }[] | null);
  const stores: CtxStore[] = ((orgs.data ?? []) as { id: string; display_name: string; handle: string | null; payouts_enabled: boolean; created_at: string }[]).map((o) => ({
    id: o.id, name: o.display_name, handle: o.handle, listings: listed.get(o.id) ?? 0, one_photo: onePhoto.get(o.id) ?? 0,
    payouts: o.payouts_enabled, shares30: shared.get(o.id) ?? 0, orders30: sold.get(o.id) ?? 0, age_days: daysSince(o.created_at, now) ?? 0,
  }));
  const pend: Partial<Record<GrowthAgentKey, number>> = {};
  for (const r of (pending.data ?? []) as { agent_key: GrowthAgentKey }[]) pend[r.agent_key] = (pend[r.agent_key] ?? 0) + 1;

  // Pages the SEO writer made: which are live on the site now (the owner publishes them).
  const recentRows = (recent.data ?? []) as { agent_key: string; kind: DraftKind; title: string; status: string; published_ref: string | null }[];
  const pageIds = recentRows.map((r) => /^site_page:([0-9a-f-]{36})$/.exec(r.published_ref ?? "")?.[1]).filter((x): x is string => Boolean(x));
  const { data: pages } = pageIds.length ? await db.from("site_pages").select("id, slug, is_published").in("id", pageIds) : { data: [] };
  const pageById = new Map(((pages ?? []) as { id: string; slug: string; is_published: boolean }[]).map((p) => [p.id, p]));
  const planMeta = ((plan.data ?? []) as { meta: { priority?: Priority; assignments?: Partial<Record<GrowthAgentKey, string>> } }[])[0]?.meta ?? {};
  const team: TeamBrief = {
    priority: planMeta.priority ?? null,
    assignments: planMeta.assignments ?? {},
    recent: recentRows.map((r) => {
      const page = pageById.get(/^site_page:(.+)$/.exec(r.published_ref ?? "")?.[1] ?? "");
      return { agent: r.agent_key, kind: r.kind, title: r.title, slug: page?.slug ?? null, status: page ? (page.is_published ? "live" : "unpublished") : r.status };
    }),
  };

  return {
    siteUrl: siteUrl(),
    team,
    date: new Date(now).toISOString().slice(0, 10),
    metrics: metrics.data as Metrics,
    listings: listings.items.slice(0, 12).map((l): CtxListing => ({
      title: l.title, city: l.vendor_city, share_code: l.share_code, category: l.category_name_en,
      mode: l.daily_rate_cents != null ? "rent" : !l.sale_price_cents ? "free" : "buy",
      price_cents: l.daily_rate_cents ?? l.sale_price_cents,
    })),
    requests: requests.map((r) => ({ id: r.id, title: r.title, city: r.city, wants: r.wants, offers: r.offers, category: r.category_en })),
    stores,
    prospects: ((prospects.data ?? []) as { id: string; name: string; kind: string; city: string | null; email: string | null; consent_basis: string; status: string; last_contacted_at: string | null }[])
      .map((p): CtxProspect => ({ id: p.id, name: p.name, kind: p.kind, city: p.city, email: p.email, consent: p.consent_basis, status: p.status, last_contacted_days: daysSince(p.last_contacted_at, now) })),
    pending: pend,
  };
}

const KINDS = ["plan", "report", "social_post", "seo_page", "blog_post", "outreach_email", "store_tip", "campaign"] as const;
const aiSchema = z.object({
  drafts: z.array(z.object({
    kind: z.enum(KINDS),
    title: z.string().max(200),
    body: z.string().max(8000),
    channel: z.string().max(40).nullable(),
    organization_id: z.string().max(40).nullable(),
    prospect_id: z.string().max(40).nullable(),
    slug: z.string().max(80).nullable(),
  })).max(6),
});

function systemPrompt(key: GrowthAgentKey) {
  const a = growthAgent(key)!;
  return [
    `You are the ${a.name} on the growth team of Pluvo (tagline "More possibilities."), a new local marketplace in New Brunswick, Canada, where people and shops rent, sell and give away things, and post "wanted" requests.`,
    `Your job: ${a.mission}`,
    `You may only produce these draft kinds: ${a.kinds.join(", ")}. Every draft is reviewed by the owner before anything is sent, posted or published.`,
    "Rules you never break:",
    ...a.guardrails.map((g) => `- ${g}`),
    "- Use only facts, numbers, listings, towns and links from the context. If data is thin, say so and suggest how to get it.",
    "- Never include phone numbers or email addresses in public posts. Payments and messages always stay in the app.",
    "- Never call anything insured, guaranteed or protected beyond: deposits are a hold on the card, released after a good return.",
    "- Fees: listing is free; stores keep 90% (10% commission); buyers pay the listed price plus HST.",
    "- Social posts: short, warm, local, English first then French. Include the tagged link from the context when you mention a listing.",
    "- Store tips: set organization_id to a store id from the context; title under 140 characters, body under 900, no contact details.",
    "- Outreach emails: only to prospects in the context whose consent is not 'none' and status is 'new' (or 'contacted' 7+ days ago for a follow-up); set prospect_id; first line 'Subject: ...'; end with a line saying they can reply 'no thanks' and won't be emailed again. Sign as [Your name].",
    "- Landing pages and articles: Markdown, a clear H1, helpful sections, internal links like /browse?mode=rent; set slug (lowercase words joined by hyphens).",
    "Return at most 6 drafts, the most useful first.",
  ].join("\n");
}

/** Keeps only drafts this agent may make, aimed at real stores and contactable prospects. */
export function checkDrafts(key: GrowthAgentKey, drafts: DraftInput[], ctx: GrowthContext): DraftInput[] {
  const a = growthAgent(key)!;
  const storeIds = new Set(ctx.stores.map((s) => s.id));
  const okProspect = new Set(ctx.prospects.filter((p) => p.email && p.consent !== "none" && p.status !== "do_not_contact" && p.status !== "not_interested").map((p) => p.id));
  return drafts.filter((d) => {
    if (!a.kinds.includes(d.kind) || !d.title.trim() || !d.body.trim()) return false;
    if (d.kind === "store_tip") return storeIds.has(String(d.meta?.organization_id ?? ""));
    if (d.kind === "outreach_email") return okProspect.has(String(d.meta?.prospect_id ?? ""));
    return true;
  }).map((d) => ({ ...d, title: d.title.trim().slice(0, 200), body: d.body.trim().slice(0, 20000) }));
}

export type RunResult = { ok: true; created: number; source: "ai" | "template" } | { ok: false; error: "off" | "queue_full" | "limit" | "failed" };

/**
 * Runs one growth agent: the AI writes the drafts when the provider and this agent are on; the
 * built-in writer does when the provider is off or the AI call fails. Everything lands in the
 * approval queue as a draft.
 */
export async function runGrowthAgent(key: GrowthAgentKey, opts: { staffId: string | null; trigger: "manual" | "daily" }): Promise<RunResult> {
  const db = createSupabaseAdminClient();
  const { data: agent } = await db.from("ai_agents").select("enabled, daily_run_limit").eq("key", key).maybeSingle();
  if (!agent?.enabled) return { ok: false, error: "off" };
  const since = new Date(Date.now() - DAY).toISOString();
  const [{ count: runs }, { count: waiting }] = await Promise.all([
    db.from("ai_runs").select("id", { count: "exact", head: true }).eq("agent_key", key).gte("created_at", since),
    db.from("growth_drafts").select("id", { count: "exact", head: true }).eq("agent_key", key).eq("status", "draft"),
  ]);
  if ((runs ?? 0) >= agent.daily_run_limit) return { ok: false, error: "limit" };
  if (opts.trigger === "daily" && (waiting ?? 0) >= QUEUE_CAP) return { ok: false, error: "queue_full" };

  let ctx: GrowthContext;
  try {
    ctx = await gatherContext(opts.staffId);
  } catch (e) {
    console.error("growth context failed", e);
    return { ok: false, error: "failed" };
  }

  // No plan this week yet: work from the same rules the Director uses.
  if (!ctx.team?.priority) {
    const t = teamAssignments(ctx);
    ctx.team = { recent: ctx.team?.recent ?? [], priority: t.priority, assignments: t.assignments };
  }

  let drafts: DraftInput[] = [];
  let source: "ai" | "template" = "template";
  if (aiProviderOn()) {
    const res = await runAgent({
      key, profileId: opts.staffId, schema: aiSchema, maxTokens: 6000, system: systemPrompt(key),
      prompt: [
        `Today's team priority: ${ctx.team?.priority}. Your assignment from the Growth Director: ${ctx.team?.assignments[key] ?? "use your judgement"}.`,
        key === "orchestrator" ? "Write the plan and end it with one line per teammate saying what they should do today." : "Build on what teammates recently made (team.recent in the context) instead of repeating it.",
        `Context (JSON):\n${JSON.stringify(ctx)}`,
        "Write today's drafts.",
      ].join("\n\n"),
    });
    if (res.ok) {
      source = "ai";
      drafts = res.output.drafts.map((d) => ({
        kind: d.kind as DraftKind, title: d.title, body: d.body, channel: d.channel,
        meta: {
          ...(d.organization_id ? { organization_id: d.organization_id } : {}),
          ...(d.prospect_id ? { prospect_id: d.prospect_id, to: ctx.prospects.find((p) => p.id === d.prospect_id)?.email ?? null } : {}),
          ...(d.slug ? { slug: d.slug } : {}),
          ...(d.kind === "store_tip" ? { tip_title: d.title.replace(/^[^:]{1,80}:\s*/, ""), link: "/sell" } : {}),
        },
      }));
    }
  }
  drafts = checkDrafts(key, drafts, ctx);
  // The Director's plan always carries the structured assignments the others read.
  if (key === "orchestrator" && source === "ai") {
    const t = teamAssignments(ctx);
    drafts = drafts.map((d) => (d.kind === "plan" ? { ...d, meta: { ...d.meta, priority: t.priority, assignments: t.assignments } } : d));
  }
  if (!drafts.length) {
    source = "template";
    drafts = checkDrafts(key, TEMPLATES[key](ctx), ctx);
  }
  if (source === "template") {
    await db.from("ai_runs").insert({ agent_key: key, profile_id: opts.staffId, model: "template", status: "ok", note: `${opts.trigger}: ${drafts.length} drafts` });
  }
  if (!drafts.length) return { ok: true, created: 0, source };
  const { error } = await db.from("growth_drafts").insert(drafts.map((d) => ({
    agent_key: key, kind: d.kind, title: d.title, body: d.body, channel: d.channel ?? null, meta: d.meta ?? {}, source,
  })));
  if (error) {
    console.error("growth drafts insert failed", error);
    return { ok: false, error: "failed" };
  }
  return { ok: true, created: drafts.length, source };
}

/** The daily job: every agent the owner switched on and scheduled, in team order. Drafts only. */
export async function runScheduledGrowthAgents() {
  const { data } = await createSupabaseAdminClient().from("ai_agents").select("key").eq("enabled", true).eq("auto_daily", true);
  const on = new Set(((data ?? []) as { key: string }[]).map((r) => r.key));
  const keys = TEAM_ORDER.filter((k) => on.has(k));
  const out: Record<string, string> = {};
  for (const key of keys) {
    const r = await runGrowthAgent(key, { staffId: null, trigger: "daily" });
    out[key] = r.ok ? `${r.created} (${r.source})` : r.error;
  }
  return out;
}
