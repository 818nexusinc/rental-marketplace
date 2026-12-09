import { describe, expect, it } from "vitest";
import { passportSummary, reliabilityLines, storeTrackLabel, type CustomerPassport } from "./track-record-format";

const base: CustomerPassport = { order_number: "RM-ABCDEF1234", customer_name: "Robin R.", member_since: "2026-12-01", verified_kinds: [], test_kinds: [],
  completed_rentals: 0, completed_purchases: 0, late_returns: 0, problem_returns: 0 };

describe("track records", () => {
  it("labels a store's record in both languages", () => {
    expect(storeTrackLabel(0, "2026-12-01", false)).toBe("On the platform since December 2026");
    expect(storeTrackLabel(1, "2026-12-01", false)).toBe("1 completed order · On the platform since December 2026");
    expect(storeTrackLabel(3, "2026-12-01", true)).toBe("3 commandes terminées · Sur la plateforme depuis décembre 2026");
  });
  it("summarises a new customer plainly", () => {
    const s = passportSummary(base);
    expect(s.checks).toBe("No live checks yet");
    expect(s.history).toBe("First order · member since December 2026");
    expect(s.flags).toEqual([]);
  });
  it("keeps live and test-mode checks apart and lists flags", () => {
    const s = passportSummary({ ...base, verified_kinds: ["email"], test_kinds: ["email", "identity_document", "phone"],
      completed_rentals: 2, completed_purchases: 1, late_returns: 1, problem_returns: 1 });
    expect(s.checks).toBe("Verified: email · test mode: ID, phone");
    expect(s.history).toBe("2 rentals returned, 1 purchase picked up · member since December 2026");
    expect(s.flags).toEqual(["1 late return", "1 return with a reported problem"]);
  });
  it("says when the address was given by the customer rather than read from an ID", () => {
    expect(passportSummary({ ...base, verified_kinds: ["address", "phone"], address_source: "declared" }).checks).toBe("Verified: address on file, phone");
    expect(passportSummary({ ...base, verified_kinds: ["address"], address_source: "document" }).checks).toBe("Verified: address");
  });
  it("summarises a customer in French for French store pages", () => {
    const s = passportSummary({ ...base, verified_kinds: ["email"], test_kinds: ["phone"], completed_rentals: 2, late_returns: 1 }, true);
    expect(s.checks).toBe("Vérifié : courriel · mode test : téléphone");
    expect(s.history).toBe("2 locations retournées · membre depuis décembre 2026");
    expect(s.flags).toEqual(["1 retour en retard"]);
  });
  it("adds stores' ratings of the customer when there are some", () => {
    expect(passportSummary({ ...base, completed_rentals: 1, rating_avg: "4.5", rating_count: 2 }).history)
      .toBe("1 rental returned, rated 4.5/5 by stores (2) · member since December 2026");
    expect(passportSummary({ ...base, rating_avg: 5, rating_count: 1 }, true).history)
      .toBe("noté 5,0/5 par les boutiques (1) · membre depuis décembre 2026");
  });
  it("says how a store keeps its word once there's enough history", () => {
    const base = { requests_received: 4, requests_answered: 4, median_answer_minutes: 95, confirmed_orders: 6, store_cancellations: 0 };
    expect(reliabilityLines(base, false)).toEqual(["Usually answers booking requests within 2 hours", "No cancellations by the store in 6 orders"]);
    expect(reliabilityLines({ ...base, requests_received: 5, median_answer_minutes: 30, store_cancellations: 1 }, true))
      .toEqual(["Répond habituellement aux demandes de réservation en moins d'une heure", "A répondu à 4 demandes sur 5", "1 annulation par la boutique sur 6 commandes"]);
    expect(reliabilityLines({ ...base, median_answer_minutes: 2000 }, false)[0]).toBe("Usually answers booking requests in a day or more");
    expect(reliabilityLines({ requests_received: 2, requests_answered: 2, median_answer_minutes: 10, confirmed_orders: 4, store_cancellations: 0 }, false)).toEqual([]);
  });
});
