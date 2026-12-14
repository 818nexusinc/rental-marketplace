/**
 * Ranking for the header's type-ahead search. Pure, so it's tested and shared by the
 * suggestion endpoint and the search box.
 */

/** Lower-case, accents off, punctuation to spaces: "Vélo-cargo!" → "velo cargo". */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();
}

/** How well a text matches what was typed: 0 = no match; higher is better. */
export function score(text: string, typed: string): number {
  const t = fold(text), q = fold(typed);
  if (!q || !t) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  const words = t.split(" ");
  if (words.some((w) => w.startsWith(q))) return 60;
  // Every typed word starts some word in the text ("tent cole" → "Coleman tent").
  const parts = q.split(" ").filter(Boolean);
  if (parts.length > 1 && parts.every((p) => words.some((w) => w.startsWith(p)))) return 50;
  if (t.includes(q)) return 30;
  return 0;
}

/** The best matches, best first, ties kept in their original order. */
export function rankBy<T>(items: T[], typed: string, text: (x: T) => string | string[], limit: number): T[] {
  return items
    .map((x, i) => {
      const texts = text(x);
      return { x, i, s: Math.max(...(Array.isArray(texts) ? texts : [texts]).map((t) => score(t, typed))) };
    })
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((r) => r.x);
}

/**
 * The completion shown in grey after the cursor: the rest of the first suggestion that starts
 * with exactly what was typed ("cole" → "man tent"), keeping the typed letters as they are.
 */
export function completionFor(typed: string, candidates: string[]): string {
  if (!typed.trim()) return "";
  const low = typed.toLowerCase();
  for (const c of candidates) if (c.length > typed.length && c.toLowerCase().startsWith(low)) return c.slice(typed.length);
  return "";
}

export interface SitePage { href: string; en: string; fr: string; keywords: string }

/** Pages people look for by name. */
export const SITE_PAGES: SitePage[] = [
  { href: "/browse?mode=rent", en: "Rent something", fr: "Louer un article", keywords: "rent rental borrow louer location emprunter" },
  { href: "/browse?mode=buy", en: "Buy from neighbours", fr: "Acheter à des voisins", keywords: "buy shop purchase used acheter magasiner usage" },
  { href: "/give", en: "Free items and giveaways", fr: "Articles gratuits et dons", keywords: "free give away giveaway gratuit donner don" },
  { href: "/requests", en: "Wanted: what people are looking for", fr: "Recherché : ce que les gens cherchent", keywords: "wanted want request looking for recherche demande" },
  { href: "/requests/new", en: "Ask for an item", fr: "Demander un article", keywords: "ask request want need demander besoin" },
  { href: "/post", en: "List an item", fr: "Publier un article", keywords: "list post sell rent out publish publier vendre annonce" },
  { href: "/sell/import", en: "Import from Facebook Marketplace", fr: "Importer de Facebook Marketplace", keywords: "facebook marketplace import fb importer" },
  { href: "/sell/onboarding", en: "Open a store", fr: "Ouvrir une boutique", keywords: "store shop business open boutique commerce" },
  { href: "/browse", en: "All categories", fr: "Toutes les catégories", keywords: "categories browse all catégories parcourir" },
  { href: "/how-it-works", en: "How it works", fr: "Comment ça marche", keywords: "how it works help guide comment marche aide" },
  { href: "/faq", en: "Questions and answers (FAQ)", fr: "Questions et réponses (FAQ)", keywords: "faq questions answers help deposit insurance fees réponses aide dépôt frais" },
  { href: "/orders", en: "Your orders", fr: "Vos commandes", keywords: "orders bookings rentals purchases commandes réservations" },
  { href: "/account", en: "Your account", fr: "Votre compte", keywords: "account profile settings compte profil paramètres" },
];
