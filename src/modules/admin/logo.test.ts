import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { cleanRaster, looksLikeSvg, prepareLogo, unsafeSvgReason } from "./logo";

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

  it("removes a solid background around a PNG logo, keeps other colours, and trims", async () => {
    // 400×200 grey canvas with a navy block that has a white square inside it.
    const inner = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#ffffff" } }).png().toBuffer();
    const block = await sharp({ create: { width: 160, height: 80, channels: 3, background: "#0b2636" } }).composite([{ input: inner, left: 60, top: 20 }]).png().toBuffer();
    const src = await sharp({ create: { width: 400, height: 200, channels: 3, background: "#e4e4e4" } }).composite([{ input: block, left: 120, top: 60 }]).png().toBuffer();
    const { png, removed } = await cleanRaster(new Uint8Array(src));
    expect(removed).toBe(true);
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(info.width / info.height).toBeCloseTo(2, 1); // trimmed to the block
    const px = (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
    expect(px(2, 2)[3]).toBeGreaterThan(240); // navy edge stays
    expect(px(Math.round(info.width / 2), Math.round(info.height / 2))).toEqual([255, 255, 255, 255]); // white inside stays
  });

  it("leaves a logo that already has transparency alone apart from trimming", async () => {
    const dot = await sharp({ create: { width: 50, height: 50, channels: 4, background: { r: 34, g: 197, b: 94, alpha: 1 } } }).png().toBuffer();
    const src = await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: dot, left: 100, top: 100 }]).png().toBuffer();
    const { png, removed } = await cleanRaster(new Uint8Array(src));
    expect(removed).toBe(false);
    expect((await sharp(png).metadata()).width).toBe(50);
  });

  it("refuses files that aren't images, and files over 1 MB", async () => {
    expect(await prepareLogo(file("hello", "a.txt"))).toEqual({ ok: false, reason: "logo_type" });
    expect(await prepareLogo(file(new Uint8Array(1_000_001), "big.png"))).toEqual({ ok: false, reason: "logo_too_big" });
  });
});
