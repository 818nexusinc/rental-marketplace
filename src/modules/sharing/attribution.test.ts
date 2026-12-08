import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { visitorHash } from "./attribution";

describe("visitorHash", () => {
  it("is stable within a day and changes across days and salts", () => {
    const a = visitorHash("salt-0123456789ab", "UA", "1.2.3.4", "2027-01-01");
    expect(a).toBe(visitorHash("salt-0123456789ab", "UA", "1.2.3.4", "2027-01-01"));
    expect(a).not.toBe(visitorHash("salt-0123456789ab", "UA", "1.2.3.4", "2027-01-02"));
    expect(a).not.toBe(visitorHash("other-salt-012345", "UA", "1.2.3.4", "2027-01-01"));
    expect(a).not.toContain("1.2.3.4");
    expect(a).toHaveLength(22);
  });
});
