import "server-only";
import { cacheLife } from "next/cache";
import { ACTIVATION_DEPENDENCIES, modeFromEnv } from "@/modules/integrations/registry";
import { IntegrationUnavailableError } from "@/modules/integrations/types";
import { parseGeocodeResponse, type GeocodeResult } from "./geocode-parse";

export function geocodingEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return modeFromEnv(env.GOOGLE_MAPS_MODE) !== "disabled" && Boolean(env.GOOGLE_MAPS_SERVER_KEY?.trim());
}

/** Geocodes text in Canada with Google's Geocoding API (server key). */
export async function geocode(text: string): Promise<GeocodeResult | null> {
  if (!geocodingEnabled()) throw new IntegrationUnavailableError("google_maps", ACTIVATION_DEPENDENCIES.google_maps);
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", text);
  url.searchParams.set("components", "country:CA");
  url.searchParams.set("region", "ca");
  url.searchParams.set("key", process.env.GOOGLE_MAPS_SERVER_KEY!.trim());
  const res = await fetch(url, { signal: AbortSignal.timeout(6000), cache: "no-store" });
  return parseGeocodeResponse(await res.json());
}

/**
 * Where a customer searches from (postal code or town). Cached for a week per text, so repeat
 * searches don't cost an API call. Returns null when off or not found.
 */
export async function geocodeSearchOrigin(text: string): Promise<{ lat: number; lng: number } | null> {
  "use cache";
  cacheLife("weeks");
  if (!geocodingEnabled()) return null;
  try {
    const r = await geocode(`${text}, NB`);
    return r ? { lat: r.lat, lng: r.lng } : null;
  } catch (e) {
    console.error("origin geocoding failed", e);
    return null;
  }
}
