import { describe, expect, it } from "vitest";
import { commitmentWindow, toTstzRange, windowsOverlap } from "./commitment";

describe("commitmentWindow", () => {
  const base = {
    usageStart: new Date("2027-01-10T15:00:00Z"),
    usageEnd: new Date("2027-01-12T15:00:00Z"),
    prepLeadMinutes: 120,
    turnaroundMinutes: 240,
  };

  it("adds prep before and turnaround after", () => {
    const w = commitmentWindow(base);
    expect(w.start.toISOString()).toBe("2027-01-10T13:00:00.000Z");
    expect(w.end.toISOString()).toBe("2027-01-12T19:00:00.000Z");
    expect(toTstzRange(w)).toBe("[2027-01-10T13:00:00.000Z,2027-01-12T19:00:00.000Z)");
  });

  it("includes transit for shipped rentals", () => {
    const w = commitmentWindow({ ...base, outboundTransitMinutes: 1440, returnTransitMinutes: 1440 });
    expect(w.start.toISOString()).toBe("2027-01-09T13:00:00.000Z");
    expect(w.end.toISOString()).toBe("2027-01-13T19:00:00.000Z");
  });

  it("treats touching windows as not overlapping", () => {
    const a = { start: new Date("2027-01-01"), end: new Date("2027-01-02") };
    const b = { start: new Date("2027-01-02"), end: new Date("2027-01-03") };
    expect(windowsOverlap(a, b)).toBe(false);
    expect(windowsOverlap(a, { ...b, start: new Date("2027-01-01T12:00:00Z") })).toBe(true);
  });

  it("rejects inverted windows", () => {
    expect(() => commitmentWindow({ ...base, usageEnd: base.usageStart })).toThrow();
  });
});
