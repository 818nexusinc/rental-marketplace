import { RADII_KM, roundCoord } from "@/modules/geo/geocode-parse";

/** Browse filters from the URL, cleaned so cache keys and queries only see valid values. */
export interface BrowseFilters {
  q: string;
  category: string | null;
  city: string | null;
  mode: "rent" | "buy" | "free" | null;
  page: number;
  /** Search near a postal code or town (geocoded on the server). */
  near: string | null;
  /** Or near the visitor's own location, rounded to ~1 km. */
  lat: number | null;
  lng: number | null;
  radius: number;
  /** Price range in whole dollars (per day for rentals, the price for purchases). */
  minPrice: number | null;
  maxPrice: number | null;
  /** Rentals free for every day from `from` up to `to` (YYYY-MM-DD). */
  from: string | null;
  to: string | null;
  /** Category filter values ("a_<key>=<value>"). */
  attrs: Record<string, string>;
  sort: "new" | "price_asc" | "price_desc";
  view: "grid" | "list" | "map";
}

export const DEFAULT_RADIUS_KM = 25;

export const PAGE_SIZE = 24;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseBrowseFilters(sp: Record<string, string | string[] | undefined>): BrowseFilters {
  const q = one(sp.q).trim().replace(/\s+/g, " ").slice(0, 80);
  const category = one(sp.category).trim();
  const city = one(sp.city).trim().replace(/\s+/g, " ").slice(0, 60);
  const mode = one(sp.mode);
  const page = Number.parseInt(one(sp.page), 10);
  const near = one(sp.near).trim().replace(/\s+/g, " ").slice(0, 40);
  const lat = Number.parseFloat(one(sp.lat));
  const lng = Number.parseFloat(one(sp.lng));
  // Typed text wins over an earlier "use my location" (the button clears the text).
  const nearOk = near.length >= 2 && /^[\p{L}\p{M}\p{N}' .-]+$/u.test(near);
  const hasPoint = !nearOk && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const radius = Number.parseInt(one(sp.radius), 10);
  const from = one(sp.from);
  const to = one(sp.to);
  return {
    q,
    category: /^[a-z0-9-]{2,40}$/.test(category) ? category : null,
    city: city.length >= 2 && /^[\p{L}\p{M}' .-]+$/u.test(city) ? city : null,
    mode: mode === "rent" || mode === "buy" || mode === "free" ? mode : null,
    page: Number.isFinite(page) && page >= 1 && page <= 100 ? page : 1,
    near: nearOk ? near : null,
    lat: hasPoint ? roundCoord(lat) : null,
    lng: hasPoint ? roundCoord(lng) : null,
    radius: (RADII_KM as readonly number[]).includes(radius) ? radius : DEFAULT_RADIUS_KM,
    minPrice: dollars(one(sp.min)),
    maxPrice: dollars(one(sp.max)),
    from: ISO.test(from) && (!ISO.test(to) || to > from) ? from : null,
    to: ISO.test(from) && ISO.test(to) && to > from ? to : null,
    attrs: Object.fromEntries(Object.entries(sp).flatMap(([k, v]) => {
      const m = /^a_([a-z][a-z0-9_]{1,30})$/.exec(k);
      const val = one(v).trim().slice(0, 60);
      return m && val ? [[m[1], val]] : [];
    }).slice(0, 6)),
    sort: one(sp.sort) === "price_asc" || one(sp.sort) === "price_desc" ? (one(sp.sort) as "price_asc" | "price_desc") : "new",
    view: one(sp.view) === "list" || one(sp.view) === "map" ? (one(sp.view) as "list" | "map") : "grid",
  };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
function dollars(v: string): number | null {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 && n <= 100_000 ? n : null;
}

/** Builds a /browse URL, dropping empty values and resetting to page 1 unless a page is given. */
export function browseHref(f: Partial<BrowseFilters> & { lang?: string | null }): string {
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.category) params.set("category", f.category);
  if (f.city) params.set("city", f.city);
  if (f.mode) params.set("mode", f.mode);
  if (f.near) params.set("near", f.near);
  if (f.lat != null && f.lng != null) { params.set("lat", String(f.lat)); params.set("lng", String(f.lng)); }
  if ((f.near || f.lat != null) && f.radius && f.radius !== DEFAULT_RADIUS_KM) params.set("radius", String(f.radius));
  if (f.minPrice != null) params.set("min", String(f.minPrice));
  if (f.maxPrice != null) params.set("max", String(f.maxPrice));
  if (f.from) params.set("from", f.from);
  if (f.to) params.set("to", f.to);
  for (const [k, v] of Object.entries(f.attrs ?? {})) params.set(`a_${k}`, v);
  if (f.sort && f.sort !== "new") params.set("sort", f.sort);
  if (f.view && f.view !== "grid") params.set("view", f.view);
  if (f.page && f.page > 1) params.set("page", String(f.page));
  if (f.lang) params.set("lang", f.lang);
  const s = params.toString();
  return s ? `/browse?${s}` : "/browse";
}
