/**
 * Built-in writers for each growth agent. They run when the AI provider is off (or as a fallback)
 * and only use real numbers and real listings from the context: nothing is invented. Pure, so
 * they are unit-tested.
 */
import type { DraftKind, GrowthAgentKey } from "./agents";

const AGENT_NAMES: Record<GrowthAgentKey, string> = {
  orchestrator: "Growth Director", marketplace: "Market Insights", matchmaker: "Demand Matcher", content_seo: "SEO and Content",
  social: "Social Media", growth: "Outreach", seller_coach: "Seller Coach", community: "Community",
};

export interface Metrics {
  days: number; members: number; members_new: number; stores: number; stores_new: number; stores_payouts: number;
  listings: number; listings_new: number; rent_offers: number; sale_offers: number; free_offers: number;
  orders: number; gmv_cents: number; requests_open: number; requests_new: number; requests_unanswered: number;
  visits: number; shares: number;
  top_channels: { channel: string; n: number }[];
  top_categories: { slug: string; name_en: string; listings: number; requests: number }[];
  towns: { city: string; stores: number }[];
}

export interface CtxListing { title: string; city: string | null; mode: "rent" | "buy" | "free"; price_cents: number | null; share_code: string; category: string | null }
export interface CtxRequest { id: string; title: string; city: string; wants: string[]; offers: number; category: string | null }
export interface CtxStore { id: string; name: string; handle: string | null; listings: number; one_photo: number; payouts: boolean; shares30: number; orders30: number; age_days: number }
export interface CtxProspect { id: string; name: string; kind: string; city: string | null; email: string | null; consent: string; status: string; last_contacted_days: number | null }

/** What the rest of the team is doing: today's assignments and recent approved work. */
export interface TeamBrief {
  priority: Priority | null;
  assignments: Partial<Record<GrowthAgentKey, string>>;
  /** status "live" = a page or article that is published on the site now. */
  recent: { agent: string; kind: DraftKind; title: string; slug: string | null; status: string }[];
}
export type Priority = "supply" | "demand" | "activation" | "trust" | "reach";

export interface GrowthContext {
  siteUrl: string;
  team?: TeamBrief;
  date: string; // YYYY-MM-DD
  metrics: Metrics;
  listings: CtxListing[];
  requests: CtxRequest[];
  stores: CtxStore[];
  prospects: CtxProspect[];
  pending: Partial<Record<GrowthAgentKey, number>>;
}

export interface DraftInput {
  kind: DraftKind;
  title: string;
  body: string;
  channel?: string | null;
  meta?: Record<string, unknown>;
}

const cad = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
const link = (ctx: GrowthContext, path: string, source: string) => {
  const u = new URL(path, ctx.siteUrl);
  u.searchParams.set("utm_source", source);
  u.searchParams.set("utm_medium", "social_share");
  u.searchParams.set("utm_campaign", "growth_agent");
  return u.toString();
};
const priceLine = (l: CtxListing) =>
  l.mode === "free" ? "free" : l.price_cents == null ? "" : l.mode === "rent" ? `${cad(l.price_cents)}/day` : cad(l.price_cents);
const month = (ctx: GrowthContext) => Number(ctx.date.slice(5, 7));
const SEASON: Record<number, { en: string; idea: string }> = {
  1: { en: "winter", idea: "snow blowers, skates and indoor party gear" }, 2: { en: "winter", idea: "snowshoes, skis and Valentine's dinner kit" },
  3: { en: "spring", idea: "pressure washers, ladders and spring clean-outs" }, 4: { en: "spring", idea: "garden tools, tillers and bikes" },
  5: { en: "spring", idea: "camping gear, kayaks and yard-sale finds" }, 6: { en: "summer", idea: "tents, coolers, wedding and graduation party gear" },
  7: { en: "summer", idea: "camping, beach gear, canoes and event tents" }, 8: { en: "summer", idea: "back-to-school, moving trucks and dollies" },
  9: { en: "fall", idea: "moving gear, desks and kids' sports equipment" }, 10: { en: "fall", idea: "leaf blowers, Halloween decor and costumes" },
  11: { en: "fall", idea: "holiday party gear, tables and chairs" }, 12: { en: "winter", idea: "holiday hosting gear, toys and gifts to pass on" },
};

function gaps(ctx: GrowthContext) {
  return ctx.metrics.top_categories.filter((c) => c.requests > 0 && c.listings < 3).sort((a, b) => b.requests - a.requests);
}

/**
 * Today's single priority and a job for every agent, from the numbers. Pure, so it is tested;
 * the plan stores it and every other agent reads its own line.
 */
export function teamAssignments(ctx: GrowthContext): { priority: Priority; assignments: Record<GrowthAgentKey, string> } {
  const m = ctx.metrics;
  const gap = gaps(ctx)[0]?.name_en;
  const town = m.towns[0]?.city ?? "Moncton";
  const nextTown = ["Moncton", "Dieppe", "Riverview", "Fredericton", "Saint John", "Shediac", "Sackville"].find((t) => !m.towns.some((x) => x.city === t)) ?? "Fredericton";
  const priority: Priority = m.listings < 50 ? "supply" : m.requests_unanswered > 3 ? "demand" : m.stores_payouts < m.stores ? "trust" : m.orders < 10 ? "activation" : "reach";
  const why: Record<Priority, string> = {
    supply: `Supply first: ${m.listings} live listings, aim for 50.`,
    demand: `Answer demand: ${m.requests_unanswered} requests are waiting.`,
    trust: `Get stores paid: ${m.stores - m.stores_payouts} can't receive payouts yet.`,
    activation: `First orders: ${m.orders} paid this week.`,
    reach: "Reach: grow visits and new towns.",
  };
  return {
    priority,
    assignments: {
      orchestrator: why[priority],
      marketplace: priority === "supply" ? "Find which categories and towns have the fewest listings." : "Report what grew this week and where visitors drop off.",
      matchmaker: m.requests_unanswered ? `Chase the ${m.requests_unanswered} unanswered requests${gap ? `, starting with ${gap}` : ""}.` : "Look for categories people search for but nobody lists.",
      content_seo: `Write the landing page for ${priority === "reach" ? nextTown : town}${gap ? ` and ${gap.toLowerCase()}` : ""}.`,
      social: priority === "supply" ? "Posts that ask people to list what they own (rent it out, earn 90%)." : "Posts featuring the newest listings and any new landing page.",
      growth: priority === "supply" || gap ? `Invite local businesses${gap ? ` in ${gap.toLowerCase()}` : ""} to list.` : "Follow up with everyone contacted 7+ days ago.",
      seller_coach: priority === "trust" ? "Get every store's payouts switched on." : "Help stuck stores get their first booking.",
      community: priority === "activation" ? "A campaign that gets the first 10 orders: friends, groups, a giveaway drive." : `A local campaign in ${town} for this season.`,
    },
  };
}

/** One line for an agent's prompt or page: its job today. */
export const myAssignment = (ctx: GrowthContext, key: GrowthAgentKey) => ctx.team?.assignments[key] ?? null;

export function planDraft(ctx: GrowthContext): DraftInput[] {
  const m = ctx.metrics;
  const moves: string[] = [];
  if (m.listings < 50) moves.push(`Supply first: only ${m.listings} live listings. Post 10 items yourself or invite 5 people with things to rent (Outreach and Partnerships has drafts ready).`);
  if (m.stores > 0 && m.stores_payouts < m.stores) moves.push(`${m.stores - m.stores_payouts} of ${m.stores} stores can't be paid yet. Approve the Seller Success Coach's payout tips.`);
  if (m.requests_unanswered > 0) moves.push(`${m.requests_unanswered} request${m.requests_unanswered === 1 ? " is" : "s are"} unanswered. Approve the Demand Matcher's nudges and the "someone is looking for" posts.`);
  if (m.visits < 100) moves.push(`Only ${m.visits} visits in ${m.days} days. Post two of the Social Media Manager's drafts in local Facebook buy-and-sell groups today.`);
  if (m.orders === 0) moves.push("No paid orders yet. Pick three good rentals and share them directly with friends and local groups to get the first reviews.");
  if (ctx.metrics.towns.length > 0 && ctx.metrics.towns.length < 4) moves.push(`Stores are in ${ctx.metrics.towns.map((t) => t.city).join(", ")} only. Publish a landing page for the next town over.`);
  moves.push(`Season: it's ${SEASON[month(ctx)].en}. Lead with ${SEASON[month(ctx)].idea}.`);
  const waiting = Object.entries(ctx.pending).filter(([, n]) => (n ?? 0) > 0).map(([k, n]) => `${k.replace(/_/g, " ")}: ${n}`).join(", ");
  const body = [
    `Plan for ${ctx.date}`,
    "",
    `Numbers (last ${m.days} days): ${m.members_new} new members, ${m.stores_new} new stores, ${m.listings_new} new listings, ${m.orders} paid orders (${cad(m.gmv_cents)}), ${m.visits} visits from shared links.`,
    `Totals: ${m.members} members, ${m.stores} stores, ${m.listings} live listings (${m.rent_offers} to rent, ${m.sale_offers} for sale, ${m.free_offers} free), ${m.requests_open} open requests.`,
    "",
    "Today's moves, most important first:",
    ...moves.slice(0, 6).map((x, i) => `${i + 1}. ${x}`),
    "",
    waiting ? `Waiting for your approval: ${waiting}.` : "Nothing is waiting for your approval.",
  ].join("\n");
  const team = teamAssignments(ctx);
  const jobs = (Object.entries(team.assignments) as [GrowthAgentKey, string][]).filter(([k]) => k !== "orchestrator")
    .map(([k, v]) => `• ${AGENT_NAMES[k]}: ${v}`);
  return [{
    kind: "plan", title: `Growth plan for ${ctx.date}`,
    body: `${body}

Today's priority: ${team.assignments.orchestrator}

Team assignments:
${jobs.join("\n")}`,
    meta: { priority: team.priority, assignments: team.assignments },
  }];
}

export function socialDrafts(ctx: GrowthContext): DraftInput[] {
  const out: DraftInput[] = [];
  // Hand-off from the SEO writer: promote pages the owner just saved or published.
  for (const p of (ctx.team?.recent ?? []).filter((r) => (r.kind === "seo_page" || r.kind === "blog_post") && r.slug && r.status === "live").slice(0, 1)) {
    out.push({
      kind: "social_post", channel: "facebook", meta: { from_agent: "content_seo", slug: p.slug },
      title: `New guide: ${p.title}`,
      body: `New on the site: ${p.title}. Everything you need to know, in plain words.\n\nNouveau sur le site : ${p.title}.\n\n${link(ctx, `${p.kind === "seo_page" ? "/p/" : "/blog/"}${p.slug}`, "facebook")}`,
    });
  }
  if (ctx.team?.priority === "supply") {
    out.push({
      kind: "social_post", channel: "facebook", meta: { from_agent: "orchestrator" },
      title: "Got things in the garage? Rent them out",
      body: `That pressure washer, tent or party speaker you use twice a year could pay for itself. List it in a minute, set your price, and keep 90% of every rental. Payments and deposits are handled in the app.\n\nVous avez des choses qui dorment au garage? Louez-les et gardez 90 % de chaque location.\n\n${link(ctx, "/post?mode=rent", "facebook")}`,
    });
  }
  // The selling point for people already on Facebook Marketplace.
  if (ctx.team?.priority === "supply" || ctx.team?.priority === "activation" || ctx.listings.length < 20) {
    out.push({
      kind: "social_post", channel: "facebook", meta: { from_agent: "social", angle: "facebook_import" },
      title: "Already on Facebook Marketplace? Bring it all in one click",
      body: `Selling on Facebook Marketplace? Bring every listing to Pluvo in one click: descriptions, prices and photos come over, nothing to retype. Your listings stay on Facebook too, and here buyers pay safely in the app.\n\nVous vendez sur Facebook Marketplace? Apportez toutes vos annonces sur Pluvo en un clic : descriptions, prix et photos compris.\n\n${link(ctx, "/sell/import", "facebook")}`,
    });
  }
  const picks = ctx.listings.slice(0, 3);
  for (const l of picks) {
    const url = link(ctx, `/l/${l.share_code}`, "facebook");
    const verb = l.mode === "rent" ? "for rent" : l.mode === "free" ? "free to a good home" : "for sale";
    const verbFr = l.mode === "rent" ? "à louer" : l.mode === "free" ? "gratuit" : "à vendre";
    out.push({
      kind: "social_post", channel: "facebook", meta: { share_code: l.share_code },
      title: `${l.title}: ${verb}${l.city ? ` in ${l.city}` : ""}`,
      body: `${l.title}, ${verb}${l.city ? ` in ${l.city}` : ""}${priceLine(l) && l.mode !== "free" ? `, ${priceLine(l)}` : ""}. Book and pay safely in the app, no cash or e-transfers.\n\n${l.title}, ${verbFr}${l.city ? ` à ${l.city}` : ""}. Réservez et payez en toute sécurité dans l'application.\n\n${url}`,
    });
  }
  if (ctx.listings.length >= 4) {
    const url = link(ctx, "/browse", "instagram");
    out.push({
      kind: "social_post", channel: "instagram",
      title: `This week: ${ctx.listings.length} new things near you`,
      body: `New near you this week:\n${ctx.listings.slice(0, 5).map((l) => `• ${l.title}${priceLine(l) ? ` (${priceLine(l)})` : ""}`).join("\n")}\n\nRent it, buy it or get it free from neighbours in New Brunswick. Link in bio.\n\n#NewBrunswick #Moncton #ShopLocal #RentDontBuy\n\n(Bio link: ${url})`,
    });
  }
  out.push({
    kind: "social_post", channel: "x",
    title: `Seasonal: ${SEASON[month(ctx)].idea}`,
    body: `Why buy ${SEASON[month(ctx)].idea.split(",")[0]} you'll use twice? Rent from neighbours in New Brunswick, pay safely in the app. ${link(ctx, "/browse?mode=rent", "x")}`,
  });
  return out;
}

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);

export function seoDrafts(ctx: GrowthContext): DraftInput[] {
  const out: DraftInput[] = [];
  const town = ctx.metrics.towns[0]?.city ?? "Moncton";
  const cats = ctx.metrics.top_categories.filter((c) => c.listings > 0).slice(0, 2);
  for (const c of cats) {
    const name = c.name_en.toLowerCase();
    out.push({
      kind: "seo_page", meta: { slug: slug(`rent ${c.name_en} ${town}`), category: c.slug, town },
      title: `Rent ${name} in ${town}`,
      body: `# Rent ${name} in ${town}\n\nNeed ${name} for a day, a weekend or a month? Borrow from people and shops in ${town} and nearby, and pay safely in the app.\n\n## How it works\n\n1. Pick what you need and the dates.\n2. Pay in the app. The deposit is a hold on your card, not a charge.\n3. Pick it up, use it and bring it back. The deposit is released.\n\n## Why rent instead of buying\n\n- Save money on things you use a few times a year.\n- Less clutter and less waste.\n- Local people earn from things they already own.\n\n## Have ${name} to rent out?\n\nList it in about a minute and keep 90% of every rental.\n\n[See ${name} for rent](/browse?category=${c.slug}&mode=rent)`,
    });
  }
  out.push({
    kind: "blog_post", meta: { slug: slug(`renting vs buying ${SEASON[month(ctx)].en} ${ctx.date.slice(0, 4)}`) },
    title: `Renting vs buying for ${SEASON[month(ctx)].en}: what makes sense`,
    body: `# Renting vs buying for ${SEASON[month(ctx)].en}\n\nThis season people need ${SEASON[month(ctx)].idea}. Here's a simple rule: if you'll use it fewer than five times a year, renting usually costs less.\n\n## A quick test\n\n- How many days a year will you use it?\n- Where will you store it?\n- Does it need upkeep (fuel, blades, batteries)?\n\n## Where to rent in New Brunswick\n\nNeighbours and local shops list tools, gear and party kit by the day. You pay in the app, and deposits are a hold on your card, not a charge.\n\n[Browse rentals near you](/browse?mode=rent)\n\n*Prices and availability depend on each store.*`,
  });
  return out;
}

export function outreachDrafts(ctx: GrowthContext): DraftInput[] {
  const ready = ctx.prospects.filter((p) => p.status === "new" && p.email && p.consent !== "none").slice(0, 5);
  const followUps = ctx.prospects.filter((p) => p.status === "contacted" && p.email && p.consent !== "none" && (p.last_contacted_days ?? 0) >= 7).slice(0, 3);
  const out: DraftInput[] = [];
  const pitch: Record<string, string> = {
    rental_business: "You already rent things out. Listing here puts your catalogue in front of people searching nearby, with bookings, deposits and payouts handled in the app. There's no monthly fee: we keep 10% of completed orders.",
    retailer: "Shoppers nearby use Pluvo to buy and rent locally. Listing your stock takes minutes, payments are handled in the app, and there's no monthly fee: we keep 10% of completed orders.",
    community_group: "Your members could share, rent out and give away things to each other safely: payments, deposits and messages stay in the app, and giveaways are free.",
    school: "Families could pass on outgrown sports gear, instruments and uniforms, or rent them for a season, safely and locally.",
    event_venue: "Your guests often need tables, chairs, sound and decor. Local rental listings could make your venue easier to book.",
    media: "Pluvo is a new New Brunswick marketplace where neighbours rent, buy and give away things locally. Happy to share numbers and stories.",
    other: "Pluvo is a new New Brunswick marketplace where neighbours and local shops rent, sell and give away things, with payments handled safely in the app.",
  };
  for (const p of ready) {
    out.push({
      kind: "outreach_email", channel: "email", meta: { prospect_id: p.id, to: p.email },
      title: `Invitation: ${p.name}`,
      body: `Subject: ${p.name} on Pluvo${p.city ? ` in ${p.city}` : ""}?\n\nHi ${p.name} team,\n\n${pitch[p.kind] ?? pitch.other}\n\nAlready selling on Facebook Marketplace? Your listings come over in one click, with descriptions, prices and photos, so there's nothing to retype.\n\nWould you like me to set up your store with you? It takes about ten minutes: ${new URL("/sell/onboarding", ctx.siteUrl).toString()}\n\nThanks,\n[Your name]\n\n—\nYou're receiving this because your contact details are published for business enquiries. Reply "no thanks" and we won't email again.`,
    });
  }
  for (const p of followUps) {
    out.push({
      kind: "outreach_email", channel: "email", meta: { prospect_id: p.id, to: p.email, follow_up: true },
      title: `Follow-up: ${p.name}`,
      body: `Subject: Re: ${p.name} on Pluvo\n\nHi again,\n\nJust following up on my note last week. Happy to answer any questions or set things up together.\n\nThanks,\n[Your name]\n\n—\nReply "no thanks" and we won't email again.`,
    });
  }
  const g = gaps(ctx)[0];
  out.push({
    kind: "campaign",
    title: g ? `Find supply for ${g.name_en}` : "Find 20 new listers this week",
    body: g
      ? `${g.requests} open request(s) in ${g.name_en} but only ${g.listings} listing(s).\n\n1. Add 5 local ${g.name_en.toLowerCase()} rental shops or owners to the outreach list (published business emails only).\n2. Approve the invitation drafts.\n3. Post the Demand Matcher's "someone is looking for" post in two local groups.`
      : `1. Add 10 local rental shops, party suppliers and tool libraries to the outreach list (published business emails only).\n2. Add 5 community groups (sports clubs, schools, churches, neighbourhood groups).\n3. Approve the invitation drafts and send them from your own email, 5 a day.`,
  });
  return out;
}

export function matchmakerDrafts(ctx: GrowthContext): DraftInput[] {
  const open = ctx.requests.filter((r) => r.offers === 0).slice(0, 4);
  const out: DraftInput[] = [];
  const gs = gaps(ctx);
  out.push({
    kind: "report",
    title: `Demand gaps (${ctx.date})`,
    body: open.length || gs.length
      ? [`Unanswered requests: ${ctx.metrics.requests_unanswered}.`, ...open.map((r) => `• ${r.title} in ${r.city} (${r.wants.join(", ")})${r.category ? `, ${r.category}` : ""}`),
        "", gs.length ? `Categories people ask for but can't find: ${gs.map((c) => `${c.name_en} (${c.requests} asked, ${c.listings} listed)`).join("; ")}.` : "No category gaps right now."].join("\n")
      : "Every open request has at least one answer. Nothing to chase today.",
  });
  for (const r of open.slice(0, 2)) {
    out.push({
      kind: "social_post", channel: "facebook", meta: { request_id: r.id },
      title: `Looking for: ${r.title} in ${r.city}`,
      body: `Someone in ${r.city} is looking for: ${r.title} (${r.wants.join(" or ")}). Have one? Rent it out, sell it or give it away in a minute:\n${link(ctx, `/requests/${r.id}`, "facebook")}`,
    });
  }
  return out;
}

export function coachDrafts(ctx: GrowthContext): DraftInput[] {
  const out: DraftInput[] = [];
  for (const s of ctx.stores) {
    let tip: { title: string; body: string; link: string } | null = null;
    if (!s.payouts && s.listings > 0) tip = { title: "Turn on payouts so you can be paid", body: "Your listings are live, but sales and rentals can't be paid out until your bank is connected. It takes about five minutes.", link: "/sell/payouts" };
    else if (s.listings === 0 && s.age_days >= 2) tip = { title: "Post your first item", body: "Stores with at least three listings get far more visits. Snap a few photos and the assistant fills in the rest.", link: "/post" };
    else if (s.one_photo > 0) tip = { title: `Add photos to ${s.one_photo} listing${s.one_photo === 1 ? "" : "s"}`, body: "Listings with three or more photos (front, side, any marks) get more bookings and fewer questions.", link: "/sell/listings" };
    else if (s.shares30 === 0 && s.listings > 0) tip = { title: "Share your store", body: "Share your store link in a local Facebook group or with friends. Each share link shows you where your visitors come from.", link: "/sell#share" };
    else if (s.orders30 === 0 && s.listings > 0 && s.age_days >= 14) tip = { title: "Try a weekend price", body: "No bookings in a while. A weekly price, a small discount for longer rentals or a promo code often gets the first booking.", link: "/sell/pricing" };
    if (tip) out.push({ kind: "store_tip", title: `${s.name}: ${tip.title}`, body: tip.body, meta: { organization_id: s.id, tip_title: tip.title, link: tip.link } });
    if (out.length >= 6) break;
  }
  if (!out.length) out.push({ kind: "report", title: "Every store looks healthy", body: "No store needs a nudge today: they all have payouts on, several photos and recent shares." });
  return out;
}

export function communityDrafts(ctx: GrowthContext): DraftInput[] {
  const town = ctx.metrics.towns[0]?.city ?? "Moncton";
  const s = SEASON[month(ctx)];
  return [
    {
      kind: "campaign", title: `${s.en[0].toUpperCase()}${s.en.slice(1)} clean-out giveaway drive in ${town}`,
      body: `Goal: 30 free listings in 7 days.\n\n1. Post in 3 ${town} buy-and-sell and community groups (copy below).\n2. Ask 5 friends to give away one thing each and share it.\n3. Feature the best giveaways on the home page (Site content > Collections).\n\nPost:\nClearing out for ${s.en}? Give your things a new home in ${town}: post a free item in a minute and a neighbour picks it up. No selling, no haggling. ${link(ctx, "/give", "facebook")}`,
    },
    {
      kind: "campaign", title: "Fundraiser partnership for a school or team",
      body: `Offer a local school, sports team or church a simple fundraiser: members list gear they don't use (rent or sell) and the group shares its store link.\n\n1. Add the group to the outreach list.\n2. Send the invitation draft.\n3. Help them set up a store with a group name.\n\nThis brings in listers and buyers who already know each other.`,
    },
    {
      kind: "social_post", channel: "facebook", title: "Neighbours helping neighbours",
      body: `Need ${s.idea.split(",")[0]} for a weekend? Have one sitting in the garage? Rent, sell or give it away to neighbours in ${town}, safely in the app.\n\n${link(ctx, "/", "facebook")}`,
    },
  ];
}

export function insightsDrafts(ctx: GrowthContext): DraftInput[] {
  const m = ctx.metrics;
  const conv = m.visits ? ((m.orders / m.visits) * 100).toFixed(1) : "0";
  const channels = m.top_channels.length ? m.top_channels.map((c) => `${c.channel} ${c.n}`).join(", ") : "no shared-link visits yet";
  const top = m.top_categories.filter((c) => c.listings > 0).slice(0, 5).map((c) => `${c.name_en} (${c.listings})`).join(", ") || "none yet";
  return [{
    kind: "report", title: `Market report, ${m.days} days to ${ctx.date}`,
    body: [
      `Members: ${m.members} (+${m.members_new}). Stores: ${m.stores} (+${m.stores_new}), ${m.stores_payouts} can be paid.`,
      `Live listings: ${m.listings} (+${m.listings_new}): ${m.rent_offers} to rent, ${m.sale_offers} for sale, ${m.free_offers} free.`,
      `Paid orders: ${m.orders}, worth ${cad(m.gmv_cents)}. Visits from shared links: ${m.visits} (${channels}). Visit-to-order rate: ${conv}%.`,
      `Requests: ${m.requests_open} open, ${m.requests_unanswered} unanswered, ${m.requests_new} new.`,
      `Biggest categories: ${top}.`,
      `Towns with stores: ${m.towns.map((t) => `${t.city} (${t.stores})`).join(", ") || "none yet"}.`,
      "",
      "What to do:",
      m.listings < 50 ? "• Supply is the constraint. Focus outreach and your own listings until there are 50+." : "• Supply is building. Shift effort to sharing and search pages.",
      gaps(ctx).length ? `• Fill the gaps: ${gaps(ctx).map((c) => c.name_en).join(", ")}.` : "• No category gaps.",
      m.visits > 0 && m.orders === 0 ? "• Visitors aren't booking yet: check prices and photos on the most-visited listings." : "",
    ].filter(Boolean).join("\n"),
  }];
}

export const TEMPLATES: Record<GrowthAgentKey, (ctx: GrowthContext) => DraftInput[]> = {
  orchestrator: planDraft, social: socialDrafts, content_seo: seoDrafts, growth: outreachDrafts,
  matchmaker: matchmakerDrafts, seller_coach: coachDrafts, community: communityDrafts, marketplace: insightsDrafts,
};

export { slug as pageSlug };
