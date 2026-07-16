// @vitest-environment node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

const ICONS = [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["apple-touch-icon.png", 180],
];

const digest = (file) =>
  createHash("sha256").update(readFileSync(`public/${file}`)).digest("hex");

describe("OffScript app icons", () => {
  it.each(ICONS)("creates an opaque, color PNG for %s", async (file, size) => {
    const metadata = await sharp(`public/${file}`).metadata();

    expect(metadata).toMatchObject({
      width: size,
      height: size,
      format: "png",
      space: "srgb",
      channels: 3,
      depth: "uchar",
      hasAlpha: false,
    });
  });

  it.each(ICONS)("keeps the full-bleed dark base on %s", async (file) => {
    const { data, info } = await sharp(`public/${file}`)
      .extract({ left: 0, top: 0, width: 1, height: 1 })
      .raw()
      .toBuffer({ resolveWithObject: true });

    expect(info.channels).toBe(3);
    expect([...data]).toEqual([0x12, 0x0e, 0x1e]);
  });

  it("uses an accessible, font-independent SVG master with a documented mask safe zone", () => {
    const source = readFileSync("public/icon-master.svg", "utf8");

    expect(source).toContain('role="img"');
    expect(source).toContain('aria-labelledby="icon-title icon-description"');
    expect(source).toContain("<title id=\"icon-title\">");
    expect(source).toContain("<desc id=\"icon-description\">");
    expect(source).toContain('data-mask-safe-zone="102 102 308 308"');
    expect(source).not.toMatch(/<text\b/i);
    expect(source).not.toMatch(/<image\b/i);
  });

  it("declares valid maskable icons and consistent install colors", () => {
    const manifest = JSON.parse(readFileSync("public/manifest.json", "utf8"));

    expect(manifest.background_color).toBe("#120E1E");
    expect(manifest.theme_color).toBe("#120E1E");
    expect(manifest.icons).toEqual([
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any maskable",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any maskable",
      },
    ]);
  });

  it("links the manifest, Apple icon, and matching browser theme", () => {
    const html = readFileSync("index.html", "utf8");

    expect(html).toContain('<link rel="manifest" href="/manifest.json" />');
    expect(html).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
    );
    expect(html).toContain('<meta name="theme-color" content="#120E1E" />');
  });

  it("regenerates byte-identical PNGs through the package command", () => {
    const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
    expect(packageJson.scripts.icons).toBe("node scripts/generate-icons.mjs");

    execFileSync(process.execPath, ["scripts/generate-icons.mjs"]);
    const first = Object.fromEntries(ICONS.map(([file]) => [file, digest(file)]));
    execFileSync(process.execPath, ["scripts/generate-icons.mjs"]);
    const second = Object.fromEntries(ICONS.map(([file]) => [file, digest(file)]));

    expect(second).toEqual(first);
  });
});
