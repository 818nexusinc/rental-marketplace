import { describe, expect, it } from "vitest";
import { addressValidated, GeocodeError, parseGeocodeResponse } from "./geocode-parse";

const ok = (locationType: string, postal = "E1C 4P1", partial = false) => ({
  status: "OK",
  results: [{
    place_id: "ChIJ123", partial_match: partial,
    geometry: { location: { lat: 46.0878, lng: -64.7782 }, location_type: locationType },
    address_components: [
      { long_name: postal, short_name: postal, types: ["postal_code"] },
      { long_name: "Moncton", short_name: "Moncton", types: ["locality", "political"] },
      { long_name: "New Brunswick", short_name: "NB", types: ["administrative_area_level_1", "political"] },
    ],
  }],
});

describe("geocoding responses", () => {
  it("reads a street-level match", () => {
    const r = parseGeocodeResponse(ok("ROOFTOP"));
    expect(r).toMatchObject({ lat: 46.0878, lng: -64.7782, placeId: "ChIJ123", precise: true, postalCode: "E1C4P1", city: "Moncton", province: "NB" });
    expect(addressValidated(r!, "e1c 4p1")).toBe(true);
    expect(addressValidated(r!, "E3B 1A1")).toBe(false);
  });
  it("treats town-level or partial matches as not validated", () => {
    expect(parseGeocodeResponse(ok("APPROXIMATE"))!.precise).toBe(false);
    expect(parseGeocodeResponse(ok("ROOFTOP", "E1C 4P1", true))!.precise).toBe(false);
  });
  it("returns null when nothing is found and throws on key or quota errors", () => {
    expect(parseGeocodeResponse({ status: "ZERO_RESULTS", results: [] })).toBeNull();
    expect(() => parseGeocodeResponse({ status: "REQUEST_DENIED", error_message: "bad key" })).toThrow(GeocodeError);
  });
});
