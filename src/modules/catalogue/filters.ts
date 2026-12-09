/** Browse filters from the URL, cleaned so cache keys and queries only see valid values. */
export interface BrowseFilters {
  q: string;
  category: string | null;
  city: string | null;
  mode: "rent" | "buy" | "free" | null;
  page: number;
}

export const PAGE_SIZE = 24;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseBrowseFilters(sp: Record<string, string | string[] | undefined>): BrowseFilters {
  const q = one(sp.q).trim().replace(/\s+/g, " ").slice(0, 80);
  const category = one(sp.category).trim();
  const city = one(sp.city).trim().replace(/\s+/g, " ").slice(0, 60);
  const mode = one(sp.mode);
  const page = Number.parseInt(one(sp.page), 10);
  return {
    q,
    category: /^[a-z0-9-]{2,40}$/.test(category) ? category : null,
    city: city.length >= 2 && /^[\p{L}\p{M}' .-]+$/u.test(city) ? city : null,
    mode: mode === "rent" || mode === "buy" || mode === "free" ? mode : null,
    page: Number.isFinite(page) && page >= 1 && page <= 100 ? page : 1,
  };
}

/** Builds a /browse URL, dropping empty values and resetting to page 1 unless a page is given. */
export function browseHref(f: Partial<BrowseFilters> & { lang?: string | null }): string {
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.category) params.set("category", f.category);
  if (f.city) params.set("city", f.city);
  if (f.mode) params.set("mode", f.mode);
  if (f.page && f.page > 1) params.set("page", String(f.page));
  if (f.lang) params.set("lang", f.lang);
  const s = params.toString();
  return s ? `/browse?${s}` : "/browse";
}
