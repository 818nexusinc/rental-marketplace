import { describe, expect, it } from "vitest";
import { checkJobAuth } from "./auth";
import { holdExpiry } from "@/modules/booking/deposit-expiry";
import { renderEmail, type OrderFacts } from "@/modules/notifications/templates";

const secret = "s".repeat(32);

describe("checkJobAuth", () => {
  it("stays off without a long enough secret", () => {
    expect(checkJobAuth(`Bearer ${secret}`, undefined)).toBe("not_configured");
    expect(checkJobAuth("Bearer short", "short")).toBe("not_configured");
  });
  it("accepts only the exact bearer token", () => {
    expect(checkJobAuth(`Bearer ${secret}`, secret)).toBe("ok");
    expect(checkJobAuth(`Bearer ${secret}x`, secret)).toBe("unauthorized");
    expect(checkJobAuth(secret, secret)).toBe("unauthorized");
    expect(checkJobAuth(null, secret)).toBe("unauthorized");
  });
});

describe("reminder emails", () => {
  const order: OrderFacts = { orderNumber: "RM-1", kind: "rental", title: "Tent", storeName: "Moncton Tents", start: "2030-06-01", end: "2030-06-03", totalCents: 2300 };
  it("pick-up reminder names the store and the card for the deposit", () => {
    const e = renderEmail({ template: "pickup_reminder_customer", order, url: "https://x/orders/RM-1", dueOn: "2030-06-01" }, "en-CA");
    expect(e.subject).toContain("Pick-up");
    expect(e.text).toContain("Moncton Tents");
    expect(e.text).toContain("Bring the card");
    expect(e.text).not.toMatch(/insured/i);
  });
  it("return reminder in French", () => {
    const e = renderEmail({ template: "return_reminder_customer", order, url: "https://x/orders/RM-1", dueOn: "2030-06-03" }, "fr-CA");
    expect(e.subject).toContain("Retour");
    expect(e.text).toContain("dépôt");
  });
  it("expired giveaway tells each side what happened", () => {
    const g = { ...order, kind: "giveaway" as const };
    expect(renderEmail({ template: "giveaway_released", order: g, url: "u", by: "expired", toGiver: true }, "en-CA").text).toContain("available again");
    expect(renderEmail({ template: "giveaway_released", order: g, url: "u", by: "expired", toGiver: false }, "en-CA").text).toContain("expired");
  });
});

describe("late returns and deposit holds", () => {
  it("uses Stripe's capture_before when it is in the future", () => {
    const now = Date.UTC(2030, 0, 1);
    expect(holdExpiry(now / 1000 + 3600, now).getTime()).toBe(now + 3_600_000);
  });
  it("falls back to a little under 7 days", () => {
    const now = Date.UTC(2030, 0, 1);
    expect(holdExpiry(null, now).getTime()).toBe(now + 7 * 86_400_000 - 6 * 3_600_000);
    expect(holdExpiry(now / 1000 - 10, now).getTime()).toBe(now + 7 * 86_400_000 - 6 * 3_600_000);
  });
  it("overdue emails say the deposit stays held", () => {
    const order: OrderFacts = { orderNumber: "RM-2", kind: "rental", title: "Drill", storeName: "Tools NB", start: "2030-06-01", end: "2030-06-03", totalCents: 1000 };
    expect(renderEmail({ template: "overdue_customer", order, url: "u", dueOn: "2030-06-03" }, "en-CA").text).toContain("deposit stays held");
    expect(renderEmail({ template: "overdue_store", order, url: "u", dueOn: "2030-06-03" }, "fr-CA").subject).toContain("Pas encore rendu");
  });
});
