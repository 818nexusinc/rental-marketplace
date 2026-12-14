"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GROWTH_AGENTS, isGrowthAgentKey } from "@/modules/growth/agents";
import { runGrowthAgent } from "@/modules/growth/run";
import { pageSlug } from "@/modules/growth/templates";
import { requireOwner } from "./access";

/** Only paths inside the agents area. */
function back(form: FormData, fallback = "/agents") {
  const b = String(form.get("back") ?? "");
  return /^\/agents(\/[a-z_/-]*)?(\?[a-z0-9_=&-]*)?$/i.test(b) ? b : fallback;
}
function go(path: string, notice: string): never {
  revalidatePath("/agents", "layout");
  redirect(`${path}${path.includes("?") ? "&" : "?"}notice=${notice}`);
}
const errKey = (msg: string | undefined, keys: string[]) => (msg ? keys.find((k) => msg.includes(k)) ?? "failed" : null);

export async function runAgentAction(form: FormData) {
  const user = await requireOwner("/agents");
  const key = String(form.get("key") ?? "");
  if (!isGrowthAgentKey(key)) go(back(form), "failed");
  const r = await runGrowthAgent(key, { staffId: user.id, trigger: "manual" });
  go(back(form), r.ok ? (r.created ? `made_${r.created}_${r.source}` : "nothing_new") : r.error);
}

export async function runTeamAction(form: FormData) {
  const user = await requireOwner("/agents");
  const { data } = await createSupabaseAdminClient().from("ai_agents").select("key").eq("enabled", true);
  const keys = ((data ?? []) as { key: string }[]).map((r) => r.key).filter(isGrowthAgentKey);
  if (!keys.length) go(back(form), "none_on");
  // The plan goes last so it can see what the others prepared.
  keys.sort((a, b) => (a === "orchestrator" ? 1 : b === "orchestrator" ? -1 : 0));
  let made = 0;
  for (const key of keys) {
    const r = await runGrowthAgent(key, { staffId: user.id, trigger: "manual" });
    if (r.ok) made += r.created;
  }
  go(back(form), `team_${made}`);
}

export async function configureAgentAction(form: FormData) {
  const user = await requireOwner("/agents");
  const key = String(form.get("key") ?? "");
  if (!isGrowthAgentKey(key)) go(back(form), "failed");
  const db = createSupabaseAdminClient();
  const autonomy = Number(form.get("autonomy") ?? 1);
  const limit = Number(form.get("limit") ?? 20);
  const enabled = form.get("enabled") === "on";
  const { error } = await db.rpc("set_ai_agent", {
    p_staff: user.id, p_key: key, p_enabled: enabled, p_autonomy: Number.isInteger(autonomy) ? autonomy : 1, p_daily_limit: Number.isInteger(limit) ? limit : 20,
  });
  if (error) go(back(form), errKey(error.message, ["not_built", "autonomy_too_high", "not_authorized"])!);
  const { error: e2 } = await db.rpc("set_agent_schedule", { p_staff: user.id, p_key: key, p_auto: enabled && form.get("auto") === "on" });
  go(back(form), e2 ? "failed" : "saved");
}

/** Switch on the whole team at "recommend" level, each with a daily run. Drafts only. */
export async function startTeamAction(form: FormData) {
  const user = await requireOwner("/agents");
  const db = createSupabaseAdminClient();
  for (const a of GROWTH_AGENTS) {
    const { error } = await db.rpc("set_ai_agent", { p_staff: user.id, p_key: a.key, p_enabled: true, p_autonomy: 1, p_daily_limit: 20 });
    if (!error) await db.rpc("set_agent_schedule", { p_staff: user.id, p_key: a.key, p_auto: true });
  }
  go(back(form), "team_on");
}

export async function pauseTeamAction(form: FormData) {
  const user = await requireOwner("/agents");
  const db = createSupabaseAdminClient();
  const { data } = await db.from("ai_agents").select("key, autonomy_level, daily_run_limit").in("key", GROWTH_AGENTS.map((a) => a.key));
  for (const a of (data ?? []) as { key: string; autonomy_level: number; daily_run_limit: number }[]) {
    await db.rpc("set_ai_agent", { p_staff: user.id, p_key: a.key, p_enabled: false, p_autonomy: a.autonomy_level, p_daily_limit: a.daily_run_limit });
    await db.rpc("set_agent_schedule", { p_staff: user.id, p_key: a.key, p_auto: false });
  }
  go(back(form), "team_off");
}

const DRAFT_ERRORS = ["already_decided", "approve_first", "not_found", "not_authorized", "too_many_tips", "contact_details_blocked", "duplicate", "do_not_contact"];

export async function decideDraftAction(form: FormData) {
  const user = await requireOwner("/agents");
  const status = String(form.get("status") ?? "");
  if (!["draft", "approved", "done", "dismissed"].includes(status)) go(back(form), "failed");
  const title = form.get("title") == null ? null : String(form.get("title")).slice(0, 200);
  const body = form.get("body") == null ? null : String(form.get("body")).slice(0, 20000);
  const { error } = await createSupabaseAdminClient().rpc("decide_growth_draft", {
    p_staff: user.id, p_id: String(form.get("id") ?? ""), p_status: status, p_title: title, p_body: body, p_ref: null,
  });
  go(back(form), error ? errKey(error.message, DRAFT_ERRORS)! : status === "dismissed" ? "dismissed" : status === "approved" ? "approved" : "saved");
}

interface DraftRow { id: string; agent_key: string; kind: string; title: string; body: string; channel: string | null; meta: Record<string, unknown>; status: string }

/**
 * The owner's "do it" button: approves the draft if needed, then does the one thing its kind
 * allows. Pages go to Site content unpublished; tips go to the store's dashboard; emails and
 * posts are sent by the owner from their own accounts, and this only records that.
 */
export async function publishDraftAction(form: FormData) {
  const user = await requireOwner("/agents");
  const db = createSupabaseAdminClient();
  const id = String(form.get("id") ?? "");
  const { data } = await db.from("growth_drafts").select("id, agent_key, kind, title, body, channel, meta, status").eq("id", id).maybeSingle();
  const d = data as DraftRow | null;
  if (!d) go(back(form), "not_found");
  if (d.status === "draft") {
    const { error } = await db.rpc("decide_growth_draft", { p_staff: user.id, p_id: d.id, p_status: "approved", p_title: null, p_body: null, p_ref: null });
    if (error) go(back(form), errKey(error.message, DRAFT_ERRORS)!);
  }
  let ref: string;
  if (d.kind === "seo_page" || d.kind === "blog_post") {
    const supa = await createSupabaseServerClient();
    const base = pageSlug(String(d.meta?.slug ?? "") || d.title) || "page";
    const title = d.title.replace(/^#\s*/, "").slice(0, 120);
    let pageId: string | null = null;
    for (const s of [base, `${base}-2`, `${base}-${Date.now().toString(36).slice(-4)}`]) {
      const { data: pid, error } = await supa.rpc("save_site_page", {
        p_id: null, p_kind: d.kind === "seo_page" ? "page" : "post", p_slug: s.slice(0, 80), p_title_en: title, p_title_fr: title,
        p_body_en: d.body, p_body_fr: "", p_meta_en: d.body.replace(/[#*[\]()]/g, "").replace(/\s+/g, " ").trim().slice(0, 155), p_meta_fr: "", p_published: false,
      });
      if (!error) { pageId = pid as string; break; }
      if (!/duplicate|unique/i.test(error.message)) go(back(form), errKey(error.message, ["not_authorized"])!);
    }
    if (!pageId) go(back(form), "failed");
    ref = `site_page:${pageId}`;
  } else if (d.kind === "store_tip") {
    const { data: tipId, error } = await db.rpc("add_store_tip", {
      p_staff: user.id, p_org: String(d.meta?.organization_id ?? ""), p_agent: d.agent_key,
      p_title: String(d.meta?.tip_title ?? d.title).slice(0, 140), p_body: d.body.slice(0, 1000), p_link: typeof d.meta?.link === "string" ? d.meta.link : null,
    });
    if (error) go(back(form), errKey(error.message, DRAFT_ERRORS)!);
    ref = `store_tip:${tipId}`;
  } else if (d.kind === "outreach_email") {
    const pid = String(d.meta?.prospect_id ?? "");
    if (pid) {
      const { error } = await db.rpc("set_prospect_status", { p_staff: user.id, p_id: pid, p_status: "contacted" });
      if (error) go(back(form), errKey(error.message, DRAFT_ERRORS)!);
    }
    ref = "sent_by_owner";
  } else if (d.kind === "social_post") {
    ref = `posted:${d.channel ?? "social"}`;
  } else {
    const { error } = await db.rpc("decide_growth_draft", { p_staff: user.id, p_id: d.id, p_status: "done", p_title: null, p_body: null, p_ref: null });
    go(back(form), error ? errKey(error.message, DRAFT_ERRORS)! : "saved");
  }
  const { error } = await db.rpc("decide_growth_draft", { p_staff: user.id, p_id: d.id, p_status: "published", p_title: null, p_body: null, p_ref: ref });
  go(back(form), error ? errKey(error.message, DRAFT_ERRORS)! : d.kind === "seo_page" || d.kind === "blog_post" ? "page_saved" : d.kind === "store_tip" ? "tip_sent" : "recorded");
}

const PROSPECT_KINDS = ["rental_business", "retailer", "community_group", "school", "event_venue", "media", "other"];
const CONSENTS = ["none", "conspicuously_published", "existing_relationship", "express_consent"];

export async function addProspectAction(form: FormData) {
  const user = await requireOwner("/agents/outreach");
  const kind = String(form.get("kind") ?? "other");
  const consent = String(form.get("consent") ?? "none");
  const { error } = await createSupabaseAdminClient().rpc("save_outreach_prospect", {
    p_staff: user.id, p_id: null, p_name: String(form.get("name") ?? "").slice(0, 120), p_kind: PROSPECT_KINDS.includes(kind) ? kind : "other",
    p_city: String(form.get("city") ?? "").slice(0, 60), p_website: String(form.get("website") ?? "").slice(0, 200), p_email: String(form.get("email") ?? "").slice(0, 200),
    p_consent: CONSENTS.includes(consent) ? consent : "none", p_notes: String(form.get("notes") ?? "").slice(0, 2000),
  });
  go("/agents/outreach", error ? errKey(error.message, ["duplicate", "check"])! : "added");
}

/** One per line: name, email, town, type, website. Bad lines are skipped and counted. */
export async function importProspectsAction(form: FormData) {
  const user = await requireOwner("/agents/outreach");
  const consent = String(form.get("consent") ?? "none");
  const lines = String(form.get("rows") ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 200);
  const db = createSupabaseAdminClient();
  let added = 0;
  for (const line of lines) {
    const [name, email, city, kind, website] = line.split(/\s*[,;\t]\s*/);
    if (!name || name.toLowerCase() === "name") continue;
    const { error } = await db.rpc("save_outreach_prospect", {
      p_staff: user.id, p_id: null, p_name: name.slice(0, 120), p_kind: PROSPECT_KINDS.includes(kind ?? "") ? kind : "other",
      p_city: (city ?? "").slice(0, 60), p_website: (website ?? "").slice(0, 200), p_email: (email ?? "").slice(0, 200),
      p_consent: CONSENTS.includes(consent) ? consent : "none", p_notes: "",
    });
    if (!error) added++;
  }
  go("/agents/outreach", `imported_${added}_of_${lines.length}`);
}

export async function prospectStatusAction(form: FormData) {
  const user = await requireOwner("/agents/outreach");
  const status = String(form.get("status") ?? "");
  if (!["new", "contacted", "replied", "onboarded", "not_interested", "do_not_contact"].includes(status)) go("/agents/outreach", "failed");
  const { error } = await createSupabaseAdminClient().rpc("set_prospect_status", { p_staff: user.id, p_id: String(form.get("id") ?? ""), p_status: status });
  go("/agents/outreach", error ? errKey(error.message, ["do_not_contact", "not_found"])! : "saved");
}
