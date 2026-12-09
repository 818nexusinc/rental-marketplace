import { describe, expect, it } from "vitest";
import { deliveryDecision, emailConfig } from "./delivery";
import { renderEmail, type OrderFacts } from "./templates";

const rental: OrderFacts = { orderNumber: "RM-ABCDEF1234", kind: "rental", title: "Pressure washer <2000 PSI>", storeName: "Dieppe Tools",
  start: "2026-12-12", end: "2026-12-14", totalCents: 2300 };

describe("email config", () => {
  it("stays off without a key, even if a mode is set", () => {
    expect(emailConfig({ RESEND_MODE: "production" }).mode).toBe("disabled");
    expect(emailConfig({}).mode).toBe("disabled");
  });
  it("in test mode only emails listed addresses", () => {
    const cfg = emailConfig({ RESEND_MODE: "sandbox", RESEND_API_KEY: "re_x", EMAIL_TEST_RECIPIENTS: " Me@Example.com , you@example.com" });
    expect(deliveryDecision(cfg, "me@example.com")).toBe("send");
    expect(deliveryDecision(cfg, "stranger@example.com")).toBe("held");
    expect(deliveryDecision(emailConfig({}), "me@example.com")).toBe("skipped");
  });
});

describe("email templates", () => {
  it("renders a booking receipt in English with escaped HTML and a test marker", () => {
    const e = renderEmail({ template: "order_confirmed_customer", order: rental, url: "https://x.test/orders/RM-ABCDEF1234" }, "en-CA", { sandbox: true });
    expect(e.subject).toBe("[TEST] Booking confirmed: Pressure washer <2000 PSI>");
    expect(e.html).toContain("Pressure washer &lt;2000 PSI&gt;");
    expect(e.html).not.toContain("<2000");
    expect(e.text).toContain("$23.00");
    expect(e.text).toContain("https://x.test/orders/RM-ABCDEF1234");
    expect(e.text.toLowerCase()).not.toContain("insured");
  });
  it("renders French", () => {
    const e = renderEmail({ template: "request_approved_customer", order: rental, url: "https://x.test", note: "À bientôt" }, "fr-CA");
    expect(e.subject).toBe("Demande acceptée : Pressure washer <2000 PSI>");
    expect(e.text).toContain("dans les 24 heures");
    expect(e.text).toContain("À bientôt");
  });
  it("states the refund on cancellation", () => {
    const e = renderEmail({ template: "order_cancelled_customer", order: rental, url: "https://x.test", by: "customer", refundCents: 1150 }, "en-CA");
    expect(e.text).toContain("Refund: $11.50");
    const none = renderEmail({ template: "order_cancelled_customer", order: rental, url: "https://x.test", by: "customer", refundCents: 0 }, "en-CA");
    expect(none.text).toContain("No refund");
  });
});
