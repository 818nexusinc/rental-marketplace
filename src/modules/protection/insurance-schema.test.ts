import { describe, expect, it } from "vitest";
import { parseCertificateForm, sniffCertificateType } from "./insurance-schema";

function form(v: Record<string, string>) {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
}
const base = { coverageType: "commercial_liability", insuredName: "Dieppe Tools Inc.", insurerName: "Acme Mutual", policyNumber: "POL-1",
  limit: "$2,000,000", effectiveOn: "2026-01-01", expiresOn: "2027-01-01" };

describe("certificate form", () => {
  it("accepts a current certificate and reads the limit in cents", () => {
    const r = parseCertificateForm(form(base), "2026-12-09");
    expect(r.ok && r.value.limitCents).toBe(200_000_000);
  });
  it("allows a blank limit", () => {
    const r = parseCertificateForm(form({ ...base, limit: "" }), "2026-12-09");
    expect(r.ok && r.value.limitCents).toBeNull();
  });
  it("rejects an ended certificate and reversed dates", () => {
    const ended = parseCertificateForm(form({ ...base, expiresOn: "2026-12-09" }), "2026-12-09");
    expect(!ended.ok && ended.errors.expiresOn).toMatch(/already ended/);
    const reversed = parseCertificateForm(form({ ...base, effectiveOn: "2027-02-01" }), "2026-12-09");
    expect(!reversed.ok && reversed.errors.expiresOn).toMatch(/after the start/);
  });
  it("rejects an unknown coverage type and a bad limit", () => {
    const r = parseCertificateForm(form({ ...base, coverageType: "life", limit: "lots" }), "2026-12-09");
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.errors.coverageType).toBeTruthy(); expect(r.errors.limit).toBeTruthy(); }
  });
});

describe("certificate file sniffing", () => {
  it("recognises PDF and images by their bytes, not their name", () => {
    expect(sniffCertificateType(new TextEncoder().encode("%PDF-1.7\n"))).toBe("pdf");
    expect(sniffCertificateType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(sniffCertificateType(new TextEncoder().encode("<html>"))).toBeNull();
  });
});
