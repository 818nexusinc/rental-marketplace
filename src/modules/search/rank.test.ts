import { describe, expect, it } from "vitest";
import { completionFor, fold, rankBy, score, SITE_PAGES } from "./rank";

describe("type-ahead ranking", () => {
  it("folds accents and punctuation", () => {
    expect(fold("Vélo-cargo, 3 places!")).toBe("velo cargo 3 places");
  });
  it("prefers exact, then starts-with, then word starts, then contains", () => {
    expect(score("Tent", "tent")).toBe(100);
    expect(score("Tent trailer", "ten")).toBe(80);
    expect(score("Coleman tent", "ten")).toBe(60);
    expect(score("Coleman 6-person tent", "tent cole")).toBe(50);
    expect(score("Pressure washer", "ssure")).toBe(30);
    expect(score("Drill", "saw")).toBe(0);
  });
  it("ranks and limits", () => {
    const items = ["Coleman tent", "Tent trailer", "Content creator kit", "Drill"];
    expect(rankBy(items, "tent", (x) => x, 3)).toEqual(["Tent trailer", "Coleman tent", "Content creator kit"]);
  });
  it("completes what was typed from the first suggestion that starts with it", () => {
    expect(completionFor("cole", ["Coleman tent", "Cole slaw bowl"])).toBe("man tent");
    expect(completionFor("Tent", ["tent trailer"])).toBe(" trailer");
    expect(completionFor("xyz", ["Coleman tent"])).toBe("");
    expect(completionFor(" ", ["a"])).toBe("");
  });
  it("finds pages by their words, in French too", () => {
    expect(rankBy(SITE_PAGES, "facebook", (p) => [p.en, p.keywords], 1)[0].href).toBe("/sell/import");
    expect(rankBy(SITE_PAGES, "gratuit", (p) => [p.fr, p.keywords], 1)[0].href).toBe("/give");
  });
});
