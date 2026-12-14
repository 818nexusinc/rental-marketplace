import { describe, expect, it } from "vitest";
import { TEMPLATES, pageSlug, teamAssignments, type GrowthContext } from "./templates";

const base: GrowthContext = {
  siteUrl: "https://example.test",
  date: "2026-12-13",
  metrics: {
    days: 7, members: 40, members_new: 5, stores: 4, stores_new: 1, stores_payouts: 2, listings: 12, listings_new: 3,
    rent_offers: 6, sale_offers: 4, free_offers: 2, orders: 0, gmv_cents: 0, requests_open: 3, requests_new: 2, requests_unanswered: 2,
    visits: 14, shares: 3, top_channels: [{ channel: "facebook", n: 10 }],
    top_categories: [{ slug: "tools-diy", name_en: "Tools & DIY", listings: 5, requests: 0 }, { slug: "party-event", name_en: "Party & Event", listings: 1, requests: 2 }],
    towns: [{ city: "Moncton", stores: 3 }],
  },
  listings: [
    { title: "Cordless drill", city: "Moncton", mode: "rent", price_cents: 1800, share_code: "ABCDEFGH", category: "Tools & DIY" },
    { title: "Sofa", city: "Dieppe", mode: "buy", price_cents: 35000, share_code: "BCDEFGHJ", category: "Furniture" },
    { title: "Toys", city: "Riverview", mode: "free", price_cents: 0, share_code: "CDEFGHJK", category: "Baby & Kids" },
    { title: "Tent", city: "Moncton", mode: "rent", price_cents: 4500, share_code: "DEFGHJKM", category: "Camping" },
  ],
  requests: [{ id: "r1", title: "Pressure washer", city: "Moncton", wants: ["rent"], offers: 0, category: "Tools & DIY" }],
  stores: [
    { id: "s1", name: "Ada's Tools", handle: "adas-tools", listings: 3, one_photo: 0, payouts: false, shares30: 0, orders30: 0, age_days: 30 },
    { id: "s2", name: "Ben", handle: null, listings: 2, one_photo: 1, payouts: true, shares30: 1, orders30: 0, age_days: 5 },
  ],
  prospects: [
    { id: "p1", name: "Party Rentals", kind: "rental_business", city: "Moncton", email: "hi@party.test", consent: "conspicuously_published", status: "new", last_contacted_days: null },
    { id: "p2", name: "No Consent Co", kind: "retailer", city: null, email: "x@y.test", consent: "none", status: "new", last_contacted_days: null },
    { id: "p3", name: "Gone Quiet", kind: "retailer", city: null, email: "q@y.test", consent: "existing_relationship", status: "contacted", last_contacted_days: 9 },
    { id: "p4", name: "Blocked", kind: "retailer", city: null, email: "b@y.test", consent: "express_consent", status: "do_not_contact", last_contacted_days: null },
  ],
  pending: { social: 2 },
};

describe("growth templates", () => {
  it("every agent produces at least one draft from real data", () => {
    for (const [key, fn] of Object.entries(TEMPLATES)) {
      const out = fn(base);
      expect(out.length, key).toBeGreaterThan(0);
      for (const d of out) {
        expect(d.title.length).toBeGreaterThan(0);
        expect(d.title.length).toBeLessThanOrEqual(200);
        expect(d.body.length).toBeGreaterThan(0);
      }
    }
  });

  it("the plan uses the real numbers and points at what's waiting", () => {
    const [plan] = TEMPLATES.orchestrator(base);
    expect(plan.body).toContain("12 live listings");
    expect(plan.body).toContain("2 requests are unanswered");
    expect(plan.body).toContain("social: 2");
  });

  it("outreach drafts only for contacts with a consent basis, never do-not-contact", () => {
    const emails = TEMPLATES.growth(base).filter((d) => d.kind === "outreach_email");
    const ids = emails.map((d) => d.meta?.prospect_id);
    expect(ids).toContain("p1");
    expect(ids).toContain("p3"); // follow-up after 7 days
    expect(ids).not.toContain("p2");
    expect(ids).not.toContain("p4");
    for (const e of emails) expect(e.body).toMatch(/won't email again/);
  });

  it("store tips go to the right store and link inside the site", () => {
    const tips = TEMPLATES.seller_coach(base);
    const ada = tips.find((t) => t.meta?.organization_id === "s1");
    expect(ada?.title).toContain("payouts");
    for (const t of tips.filter((x) => x.kind === "store_tip")) expect(String(t.meta?.link)).toMatch(/^\//);
  });

  it("social links are tagged so visits are tracked", () => {
    const posts = TEMPLATES.social(base);
    expect(posts.some((p) => p.body.includes("utm_source=facebook"))).toBe(true);
    expect(posts.some((p) => /insured|insurance/i.test(p.body))).toBe(false);
  });

  it("matchmaker reports gaps and never names who asked", () => {
    const out = TEMPLATES.matchmaker(base);
    expect(out[0].body).toContain("Party & Event");
    expect(out.some((d) => d.body.includes("Pressure washer"))).toBe(true);
  });

  it("slugs are valid site page slugs", () => {
    expect(pageSlug("Rent Tools & DIY Moncton")).toBe("rent-tools-and-diy-moncton");
    for (const d of TEMPLATES.content_seo(base)) expect(String(d.meta?.slug)).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("the Director sets one priority and a job for every agent", () => {
    const t = teamAssignments(base);
    expect(t.priority).toBe("supply"); // 12 listings < 50
    expect(Object.keys(t.assignments)).toHaveLength(8);
    const [plan] = TEMPLATES.orchestrator(base);
    expect(plan.meta?.priority).toBe("supply");
    expect(plan.body).toContain("Team assignments:");
  });

  it("the social manager promotes a teammate's live page and asks for supply when supply is the priority", () => {
    const ctx: GrowthContext = { ...base, team: { priority: "supply", assignments: {}, recent: [
      { agent: "content_seo", kind: "seo_page", title: "Rent tools in Moncton", slug: "rent-tools-moncton", status: "live" },
      { agent: "content_seo", kind: "blog_post", title: "Draft only", slug: "draft-only", status: "unpublished" },
    ] } };
    const posts = TEMPLATES.social(ctx);
    expect(posts[0].body).toContain("/p/rent-tools-moncton");
    expect(posts.some((p) => p.body.includes("draft-only"))).toBe(false);
    expect(posts.some((p) => p.title.includes("Rent them out"))).toBe(true);
  });
});
