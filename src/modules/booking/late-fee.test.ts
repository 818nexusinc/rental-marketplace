import { describe, expect, it } from "vitest";
import { lateFee } from "./late-fee";

const end = new Date("2027-01-10T15:00:00Z");
describe("lateFee", () => {
  it("allows 2 hours' grace", () => expect(lateFee(end, new Date("2027-01-10T16:30:00Z"), 1000, 5000).daysLate).toBe(0));
  it("charges each started day after that, up to the deposit", () => {
    expect(lateFee(end, new Date("2027-01-11T18:00:00Z"), 1000, 5000)).toEqual({ daysLate: 2, feeCents: 2000 });
    expect(lateFee(end, new Date("2027-01-20T18:00:00Z"), 1000, 5000)).toEqual({ daysLate: 11, feeCents: 5000 });
  });
  it("is nothing without a fee", () => expect(lateFee(end, new Date("2027-01-12T18:00:00Z"), 0, 5000).feeCents).toBe(0));
});
