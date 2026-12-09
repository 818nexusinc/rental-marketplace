import { describe, expect, it } from "vitest";
import { checkJobAuth } from "./auth";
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
