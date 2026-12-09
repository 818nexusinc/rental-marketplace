import { describe, expect, it } from "vitest";
import { renderEmail, type OrderFacts } from "@/modules/notifications/templates";
import { MESSAGE_ERRORS, messageError, messageSchema, preview } from "./schema";

const sale: OrderFacts = { orderNumber: "RM-ABCDEF1234", kind: "sale", title: "Cooler", storeName: "Dieppe <Tools>", start: null, end: null, totalCents: 0 };

describe("order messages", () => {
  it("trims and limits messages", () => {
    expect(messageSchema.safeParse("   ").success).toBe(false);
    expect(messageSchema.parse("  hi  ")).toBe("hi");
    expect(messageSchema.safeParse("x".repeat(2001)).success).toBe(false);
  });
  it("maps database errors to known messages", () => {
    expect(messageError('new row: rate_limited')).toBe("rate_limited");
    expect(messageError("something odd")).toBe("failed");
    expect(MESSAGE_ERRORS.conversation_closed.fr).toContain("30 jours");
  });
  it("previews on one line and shortens long text", () => {
    expect(preview("Saturday\n\n10am?")).toBe("Saturday 10am?");
    const p = preview("word ".repeat(100), 50);
    expect(p.length).toBeLessThanOrEqual(50);
    expect(p.endsWith("…")).toBe(true);
  });
  it("emails the store without naming the customer, and escapes the text", () => {
    const e = renderEmail({ template: "new_message", order: sale, url: "https://x.test/sell/messages/RM-ABCDEF1234", toStore: true, preview: "<b>Saturday?</b>" }, "en-CA");
    expect(e.subject).toBe("New message from Your customer: Cooler");
    expect(e.html).toContain("&lt;b&gt;Saturday?&lt;/b&gt;");
    expect(e.text).toContain("Never pay outside the platform");
    const fr = renderEmail({ template: "new_message", order: sale, url: "https://x.test", toStore: false, preview: "Oui" }, "fr-CA");
    expect(fr.subject).toBe("Nouveau message de Dieppe <Tools> : Cooler");
    expect(fr.text).toContain("« Oui »");
  });
});
