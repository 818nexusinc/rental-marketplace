/**
 * The growth team: who each agent is, what it reads, what it prepares and the lines it never
 * crosses. Shared by the agent pages, the runner and the daily job.
 */
export type GrowthAgentKey = "orchestrator" | "social" | "content_seo" | "growth" | "matchmaker" | "seller_coach" | "community" | "marketplace";
export type DraftKind = "plan" | "report" | "social_post" | "seo_page" | "blog_post" | "outreach_email" | "store_tip" | "campaign";

export interface GrowthAgent {
  key: GrowthAgentKey;
  name: string;
  role: string;
  mission: string;
  tone: string; // tailwind bg class for the avatar
  initials: string;
  reads: string[];
  makes: string[];
  kinds: DraftKind[];
  guardrails: string[];
  /** Short line for the daily plan. */
  cadence: string;
}

const NEVER = [
  "Never sends email, texts or direct messages: you send from your own accounts.",
  "Never posts to social networks or publishes pages on its own.",
  "Never spends money, buys ads or changes prices, orders or payouts.",
  "Never invents reviews, testimonials, numbers or insurance claims.",
];

export const GROWTH_AGENTS: GrowthAgent[] = [
  {
    key: "orchestrator", name: "Growth Director", role: "Leads the team", initials: "GD", tone: "bg-ink",
    mission: "Reads the marketplace numbers every morning and writes the day's plan: the three to five moves that will grow supply, demand and trust fastest, and which agent should do each.",
    reads: ["New members, stores and listings", "Open and unanswered requests", "Visits by channel", "Orders and sales", "What every other agent has waiting for you"],
    makes: ["Daily growth plan", "Weekly priorities"],
    kinds: ["plan"],
    guardrails: ["Plans only; every task is still yours to approve.", ...NEVER.slice(2)],
    cadence: "Every morning",
  },
  {
    key: "social", name: "Social Media Manager", role: "Facebook, Instagram, TikTok, X", initials: "SM", tone: "bg-[#1877f2]",
    mission: "Turns real listings and requests into ready-to-post social posts in English and French, with the right link for each network so visits are tracked.",
    reads: ["Newest listings with photos", "Wanted requests", "Top channels by visits"],
    makes: ["Facebook group and page posts", "Instagram and TikTok captions", "X posts"],
    kinds: ["social_post"],
    guardrails: NEVER,
    cadence: "Daily",
  },
  {
    key: "content_seo", name: "SEO and Content Writer", role: "Search and articles", initials: "SC", tone: "bg-kelp",
    mission: "Writes landing pages for each town and category (\"Rent a pressure washer in Moncton\") and helpful articles people search for, so the site is found on Google and in AI answers.",
    reads: ["Categories with listings", "Towns with stores", "What people ask for"],
    makes: ["Town and category landing pages", "How-to and money-saving articles"],
    kinds: ["seo_page", "blog_post"],
    guardrails: ["Saves pages as unpublished drafts in Site content; you publish.", ...NEVER.slice(2)],
    cadence: "Twice a week",
  },
  {
    key: "growth", name: "Outreach and Partnerships", role: "Businesses and groups", initials: "OP", tone: "bg-buy",
    mission: "Keeps your list of local rental shops, retailers, community groups and venues, and drafts a personal invitation for each one, for you to send from your own email.",
    reads: ["Your outreach list and its status", "Categories that need more supply", "Towns with few stores"],
    makes: ["Personal invitation emails", "Partnership ideas", "Follow-ups after 7 days"],
    kinds: ["outreach_email", "campaign"],
    guardrails: ["Only drafts for contacts whose email is published or who agreed to hear from you (Canada's anti-spam law).", "Skips anyone marked \"do not contact\", for good.", ...NEVER],
    cadence: "Daily",
  },
  {
    key: "matchmaker", name: "Demand Matcher", role: "Requests and gaps", initials: "DM", tone: "bg-want",
    mission: "Finds requests nobody has answered and categories where people ask but nothing is listed, then prepares a nudge for the stores that could answer and a post to find new supply.",
    reads: ["Unanswered requests", "Listings per category", "Stores by category"],
    makes: ["Supply-gap reports", "\"Someone near you is looking for…\" posts", "Tips for stores that could answer"],
    kinds: ["report", "social_post", "store_tip"],
    guardrails: ["Never shares who asked: only first name, town and what they need, as the site already shows.", ...NEVER],
    cadence: "Daily",
  },
  {
    key: "seller_coach", name: "Seller Success Coach", role: "Stores that are stuck", initials: "SS", tone: "bg-rent",
    mission: "Looks at every store and spots what is holding it back (one photo, no payouts, no shares, nothing booked in 30 days) and writes a short, friendly tip you can send to its dashboard.",
    reads: ["Each store's listings, photos and payouts", "Visits and orders per store"],
    makes: ["Store tips (shown on the store's dashboard after you approve)"],
    kinds: ["store_tip"],
    guardrails: ["A tip reaches a store only after you approve it, and at most five are open at once.", ...NEVER],
    cadence: "Daily",
  },
  {
    key: "community", name: "Community and Referrals", role: "Local buzz", initials: "CR", tone: "bg-give",
    mission: "Plans the local campaigns that get a marketplace started: Facebook group posts, giveaway drives, spring clean-outs, school and team fundraisers, and referral pushes.",
    reads: ["Season and upcoming dates", "Towns and categories", "Free items and giveaways"],
    makes: ["Campaign plans with ready copy", "Group posts", "Event ideas"],
    kinds: ["campaign", "social_post"],
    guardrails: NEVER,
    cadence: "Weekly",
  },
  {
    key: "marketplace", name: "Market Insights Analyst", role: "Numbers and trends", initials: "MI", tone: "bg-zinc-600",
    mission: "Writes a plain-English weekly report: what grew, what didn't, which towns and categories are ahead or behind, and what to do about it.",
    reads: ["All marketplace numbers", "Categories, towns and channels"],
    makes: ["Weekly market report"],
    kinds: ["report"],
    guardrails: ["Reports only on real data; says so when there isn't enough yet.", ...NEVER.slice(2)],
    cadence: "Weekly",
  },
];

export const growthAgent = (key: string) => GROWTH_AGENTS.find((a) => a.key === key) ?? null;
export const isGrowthAgentKey = (key: string): key is GrowthAgentKey => GROWTH_AGENTS.some((a) => a.key === key);

export const KIND_LABEL: Record<DraftKind, string> = {
  plan: "Plan", report: "Report", social_post: "Social post", seo_page: "Landing page", blog_post: "Article",
  outreach_email: "Invitation email", store_tip: "Store tip", campaign: "Campaign",
};

/** When the queue is this long, the daily run skips an agent: you are the bottleneck, not ideas. */
export const QUEUE_CAP = 20;
