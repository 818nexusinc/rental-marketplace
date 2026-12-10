import { describe, expect, it } from "vitest";
import { blockedKinds, blockedMessage, contactViolations } from "./safety";

// Same cases as supabase/tests/54_contact_blocking.test.sql, so both checks stay in step.
const strictBad = [
  "email me at jo.smith@gmail.com", "jo dot smith at gmail dot com", "jo at gmail dot com", "my gmail is jo.smith",
  "call me 506-555-0123", "(506) 555 0123", "+1 506 555 0123", "5065550123", "my number is 555-0123",
  "five oh six five five five zero one two three", "see www.example.com", "https://bit.ly/abc", "check mysite.ca",
  "whatsapp me", "text me when you get here", "my cell is below", "appelez-moi demain", "mon numéro est en bas", "find me @jo_smith",
  "can you e-transfer instead", "cash only please", "Je préfère un virement Interac",
];
const strictOk = [
  "See you Saturday at 10:30 at the side door", "Pick-up on 2027-01-15, return 2027-01-17", "It costs $1,250.00 for the week",
  "The tent fits 4 people and weighs 6 kg", "Order RM-ABCDEF0123 is ready", "Thanks! Message me here if anything changes",
  "Bonjour, la tente est prête pour samedi", "Size 120 x 60 x 75 cm",
];
const publicOk = ["Great for instagram photos", "Dewalt DCD771C2 drill, 20V", "Model 18V-55, barely used", "Works with WhatsApp video calls"];

describe("contact blocking", () => {
  it.each(strictBad)("blocks in conversations: %s", (s) => expect(contactViolations(s, true).length).toBeGreaterThan(0));
  it.each(strictOk)("allows in conversations: %s", (s) => expect(contactViolations(s, true)).toEqual([]));
  it.each(publicOk)("allows in public text: %s", (s) => expect(contactViolations(s, false)).toEqual([]));
  it("reports every kind found", () => {
    expect(contactViolations("call 506-555-0123 or jo@x.ca, e-transfer ok", true)).toEqual(expect.arrayContaining(["phone", "email", "payment"]));
  });
  it("reads the database refusal and explains it", () => {
    expect(blockedKinds({ message: "contact_details_blocked", details: "phone,email" })).toEqual(["phone", "email"]);
    expect(blockedKinds({ message: "other" })).toBeNull();
    expect(blockedMessage(["phone", "email"], false)).toMatch(/a phone number and an email address/);
  });
});
