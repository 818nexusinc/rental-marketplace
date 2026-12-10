import { describe, expect, it } from "vitest";
import { isInvitableRole, normaliseEmail, roleLabel } from "./team-roles";

describe("store team roles", () => {
  it("never lets an invitation hand out ownership", () => {
    expect(isInvitableRole("manager")).toBe(true);
    expect(isInvitableRole("owner")).toBe(false);
    expect(isInvitableRole("admin")).toBe(false);
  });
  it("labels roles in both languages", () => {
    expect(roleLabel("manager", false)).toBe("Manager");
    expect(roleLabel("manager", true)).toBe("Gestionnaire");
  });
  it("normalises emails and refuses junk", () => {
    expect(normaliseEmail("  Mia@Example.CA ")).toBe("mia@example.ca");
    expect(normaliseEmail("not an email")).toBeNull();
    expect(normaliseEmail(42)).toBeNull();
  });
});
