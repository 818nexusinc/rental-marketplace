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

/** The same descriptions in Canadian French. */
export interface GrowthAgentFr { name: string; role: string; mission: string; reads: string[]; makes: string[]; guardrails: string[]; cadence: string }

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

const NEVER_FR = [
  "N'envoie jamais de courriels, de textos ni de messages privés : vous les envoyez de vos propres comptes.",
  "Ne publie jamais sur les réseaux sociaux ni sur le site de lui-même.",
  "Ne dépense jamais d'argent, n'achète pas de publicité et ne change ni prix, ni commandes, ni versements.",
  "N'invente jamais d'avis, de témoignages, de chiffres ni de promesses d'assurance.",
];

export const GROWTH_AGENTS_FR: Record<GrowthAgentKey, GrowthAgentFr> = {
  orchestrator: {
    name: "Directeur de la croissance", role: "Dirige l'équipe", cadence: "Chaque matin",
    mission: "Lit les chiffres du marché chaque matin et rédige le plan du jour : les trois à cinq gestes qui feront grandir le plus vite l'offre, la demande et la confiance, et quel agent s'occupe de chacun.",
    reads: ["Nouveaux membres, boutiques et annonces", "Demandes ouvertes et sans réponse", "Visites par canal", "Commandes et ventes", "Tout ce que les autres agents vous ont préparé"],
    makes: ["Plan de croissance quotidien", "Priorités de la semaine"],
    guardrails: ["Planifie seulement; chaque tâche reste à approuver par vous.", ...NEVER_FR.slice(2)],
  },
  social: {
    name: "Gestionnaire des réseaux sociaux", role: "Facebook, Instagram, TikTok, X", cadence: "Chaque jour",
    mission: "Transforme les vraies annonces et demandes en publications prêtes à afficher, en français et en anglais, avec le bon lien pour chaque réseau afin de suivre les visites.",
    reads: ["Nouvelles annonces avec photos", "Demandes « recherché »", "Canaux qui amènent le plus de visites"],
    makes: ["Publications pour pages et groupes Facebook", "Légendes Instagram et TikTok", "Publications X"],
    guardrails: NEVER_FR,
  },
  content_seo: {
    name: "Rédacteur SEO et contenu", role: "Recherche et articles", cadence: "Deux fois par semaine",
    mission: "Rédige des pages pour chaque ville et catégorie (« Louer une laveuse à pression à Moncton ») et des articles utiles que les gens cherchent, pour que le site ressorte sur Google et dans les réponses des IA.",
    reads: ["Catégories avec des annonces", "Villes avec des boutiques", "Ce que les gens demandent"],
    makes: ["Pages par ville et par catégorie", "Articles pratiques et pour économiser"],
    guardrails: ["Enregistre les pages comme brouillons non publiés dans Contenu du site; c'est vous qui publiez.", ...NEVER_FR.slice(2)],
  },
  growth: {
    name: "Démarchage et partenariats", role: "Entreprises et groupes", cadence: "Chaque jour",
    mission: "Tient votre liste de boutiques de location, commerces, groupes communautaires et salles de la région, et rédige une invitation personnelle pour chacun, que vous envoyez de votre propre courriel.",
    reads: ["Votre liste de démarchage et son état", "Catégories qui manquent d'offre", "Villes avec peu de boutiques"],
    makes: ["Courriels d'invitation personnels", "Idées de partenariats", "Relances après 7 jours"],
    guardrails: ["Rédige seulement pour les contacts dont le courriel est publié ou qui ont accepté d'être joints (Loi canadienne anti-pourriel).", "Ignore pour de bon toute personne marquée « ne pas contacter ».", ...NEVER_FR],
  },
  matchmaker: {
    name: "Jumeleur de la demande", role: "Demandes et manques", cadence: "Chaque jour",
    mission: "Repère les demandes sans réponse et les catégories où l'on demande sans que rien ne soit affiché, puis prépare un rappel pour les boutiques qui pourraient répondre et une publication pour trouver de l'offre.",
    reads: ["Demandes sans réponse", "Annonces par catégorie", "Boutiques par catégorie"],
    makes: ["Rapports sur les manques d'offre", "Publications « Quelqu'un près de chez vous cherche… »", "Conseils aux boutiques qui pourraient répondre"],
    guardrails: ["Ne révèle jamais qui a demandé : seulement le prénom, la ville et le besoin, comme le site l'affiche déjà.", ...NEVER_FR],
  },
  seller_coach: {
    name: "Coach des vendeurs", role: "Boutiques bloquées", cadence: "Chaque jour",
    mission: "Examine chaque boutique, repère ce qui la freine (une seule photo, pas de versements, aucun partage, aucune réservation en 30 jours) et rédige un conseil amical que vous pouvez envoyer à son tableau de bord.",
    reads: ["Annonces, photos et versements de chaque boutique", "Visites et commandes par boutique"],
    makes: ["Conseils aux boutiques (affichés dans leur tableau de bord après votre approbation)"],
    guardrails: ["Un conseil n'atteint une boutique qu'après votre approbation, et au plus cinq sont ouverts à la fois.", ...NEVER_FR],
  },
  community: {
    name: "Communauté et parrainage", role: "Buzz local", cadence: "Chaque semaine",
    mission: "Planifie les campagnes locales qui lancent un marché : publications dans les groupes Facebook, collectes de dons, grands ménages du printemps, levées de fonds d'écoles et d'équipes, et parrainage.",
    reads: ["Saison et dates à venir", "Villes et catégories", "Articles gratuits et dons"],
    makes: ["Plans de campagne avec textes prêts", "Publications de groupe", "Idées d'événements"],
    guardrails: NEVER_FR,
  },
  marketplace: {
    name: "Analyste du marché", role: "Chiffres et tendances", cadence: "Chaque semaine",
    mission: "Rédige un rapport hebdomadaire en mots simples : ce qui a grandi, ce qui stagne, quelles villes et catégories sont en avance ou en retard, et quoi faire.",
    reads: ["Tous les chiffres du marché", "Catégories, villes et canaux"],
    makes: ["Rapport hebdomadaire du marché"],
    guardrails: ["Fait rapport seulement à partir de vraies données; le dit quand il n'y en a pas encore assez.", ...NEVER_FR.slice(2)],
  },
};

/** An agent's descriptions in the page's language. */
export function agentText(a: GrowthAgent, fr: boolean): GrowthAgentFr {
  return fr ? GROWTH_AGENTS_FR[a.key] : { name: a.name, role: a.role, mission: a.mission, reads: a.reads, makes: a.makes, guardrails: a.guardrails, cadence: a.cadence };
}

export const growthAgent = (key: string) => GROWTH_AGENTS.find((a) => a.key === key) ?? null;
export const isGrowthAgentKey = (key: string): key is GrowthAgentKey => GROWTH_AGENTS.some((a) => a.key === key);

export const KIND_LABEL_FR: Record<DraftKind, string> = {
  plan: "Plan", report: "Rapport", social_post: "Publication", seo_page: "Page d'atterrissage", blog_post: "Article",
  outreach_email: "Courriel d'invitation", store_tip: "Conseil à une boutique", campaign: "Campagne",
};
export const kindLabel = (k: DraftKind, fr: boolean) => (fr ? KIND_LABEL_FR : KIND_LABEL)[k];

export const KIND_LABEL: Record<DraftKind, string> = {
  plan: "Plan", report: "Report", social_post: "Social post", seo_page: "Landing page", blog_post: "Article",
  outreach_email: "Invitation email", store_tip: "Store tip", campaign: "Campaign",
};

/**
 * The order the team works in: the Director sets today's priority and assignments first, the
 * analysts find the facts, the writers turn them into posts, pages and invitations.
 */
export const TEAM_ORDER: GrowthAgentKey[] = ["orchestrator", "marketplace", "matchmaker", "content_seo", "social", "growth", "seller_coach", "community"];

/** When the queue is this long, the daily run skips an agent: you are the bottleneck, not ideas. */
export const QUEUE_CAP = 20;
