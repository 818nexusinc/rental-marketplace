/** Parsing and checks for Google Geocoding responses. Pure, so it can be tested. */

export interface GeocodeResult {
  lat: number;
  lng: number;
  placeId: string;
  /** Street-level match (rooftop or interpolated) without Google flagging it as partial. */
  precise: boolean;
  postalCode: string | null;
  city: string | null;
  province: string | null;
}

interface Component { long_name: string; short_name: string; types: string[] }
interface RawResult {
  geometry?: { location?: { lat?: number; lng?: number }; location_type?: string };
  place_id?: string; partial_match?: boolean; address_components?: Component[];
}

export class GeocodeError extends Error {
  constructor(public readonly status: string, message?: string) { super(`geocoding ${status}${message ? `: ${message}` : ""}`); }
}

/** First usable result, null when Google found nothing. Throws on key, quota or request errors. */
export function parseGeocodeResponse(json: unknown): GeocodeResult | null {
  const body = json as { status?: string; error_message?: string; results?: RawResult[] };
  if (body.status === "ZERO_RESULTS") return null;
  if (body.status !== "OK") throw new GeocodeError(body.status ?? "UNKNOWN", body.error_message);
  const r = body.results?.[0];
  const loc = r?.geometry?.location;
  if (!r || typeof loc?.lat !== "number" || typeof loc?.lng !== "number") return null;
  const comp = (type: string, short = false) => {
    const c = r.address_components?.find((x) => x.types.includes(type));
    return c ? (short ? c.short_name : c.long_name) : null;
  };
  const type = r.geometry?.location_type ?? "";
  return {
    lat: loc.lat, lng: loc.lng, placeId: r.place_id ?? "",
    precise: (type === "ROOFTOP" || type === "RANGE_INTERPOLATED") && !r.partial_match,
    postalCode: comp("postal_code")?.toUpperCase().replace(/\s+/g, "") ?? null,
    city: comp("locality") ?? comp("postal_town") ?? comp("administrative_area_level_3"),
    province: comp("administrative_area_level_1", true),
  };
}

/** A store address counts as validated when Google matched the street and the postal code agrees. */
export function addressValidated(r: GeocodeResult, postalCode: string): boolean {
  const want = postalCode.toUpperCase().replace(/\s+/g, "");
  return r.precise && (r.postalCode == null || r.postalCode === want || r.postalCode.slice(0, 3) === want.slice(0, 3));
}

/** Rounds a coordinate to 2 decimals (~1 km) before it goes into a URL or a cache key. */
export const roundCoord = (n: number) => Math.round(n * 100) / 100;

export const RADII_KM = [5, 10, 25, 50, 100] as const;
