import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { readFileSync } from "node:fs";
import { looksLikeSvg, prepareLogo, unsafeSvgReason } from "./logo";

const enc = (s: string) => new TextEncoder().encode(s);
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">${body}</svg>`;
const file = (data: Uint8Array | string, name = "logo.svg") => new File([(typeof data === "string" ? enc(data) : data) as Uint8Array<ArrayBuffer>], name);

describe("site logo uploads", () => {
  it("recognises SVG documents, with or without an XML declaration", () => {
    expect(looksLikeSvg(enc(svg("")))).toBe(true);
    expect(looksLikeSvg(enc(`<?xml version="1.0"?>\n<!-- Figma -->\n${svg("")}`))).toBe(true);
    expect(looksLikeSvg(enc("<html><svg></svg></html>"))).toBe(false);
  });

  it("accepts plain drawings, gradients and in-file references", () => {
    expect(unsafeSvgReason(svg('<defs><linearGradient id="g"/></defs><rect fill="url(#g)" width="10" height="10"/><use href="#g"/>'))).toBeNull();
  });

  it.each([
    ['<script>alert(1)</script>'],
    ['<rect onload="alert(1)"/>'],
    ['<a href="javascript:alert(1)"><rect/></a>'],
    ['<image href="https://evil.example/x.png"/>'],
    ['<image xlink:href="file:///etc/passwd"/>'],
    ['<foreignObject><div/></foreignObject>'],
    ['<style>@import url(https://evil.example/a.css)</style>'],
    ['<rect style="fill:url(https://evil.example/p)"/>'],
  ])("refuses active or external content: %s", async (body) => {
    expect(unsafeSvgReason(svg(body))).not.toBeNull();
    expect(await prepareLogo(file(svg(body)))).toEqual({ ok: false, reason: "logo_unsafe" });
  });

  it("refuses entity declarations", async () => {
    expect((await prepareLogo(file(`<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]>${svg("")}`)))).toEqual({ ok: false, reason: "logo_unsafe" });
  });

  it("converts the Pluvo logo SVG to a trimmed transparent PNG", async () => {
    const r = await prepareLogo(file(readFileSync("public/images/pluvo-logo.svg")));
    expect(r.ok && r.converted && r.ext === "png").toBe(true);
    if (r.ok) expect([...r.bytes.slice(1, 4)].map((c) => String.fromCharCode(c)).join("")).toBe("PNG");
  });

  it("keeps PNG uploads as they are and refuses other files", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(await prepareLogo(file(png, "a.png"))).toMatchObject({ ok: true, ext: "png", converted: false });
    expect(await prepareLogo(file("hello", "a.txt"))).toEqual({ ok: false, reason: "logo_type" });
    expect(await prepareLogo(file(new Uint8Array(1_000_001), "big.png"))).toEqual({ ok: false, reason: "logo_too_big" });
  });
});
