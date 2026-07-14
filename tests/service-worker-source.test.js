// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("public/sw.js", "utf8");

describe("service worker policy", () => {
  it.each([
    "offscript-shell-v3",
    "offscript-assets-v3",
    "offscript-trips-v3",
    "offscript-alerts-v3",
  ])("declares %s", (cache) => expect(source).toContain(cache));

  it("keeps mutations network-only", () => {
    expect(source).toContain('request.method !== "GET"');
  });

  it("routes trips and alerts through network-first", () => {
    expect(source).toContain('pathname.startsWith("/api/trip/")');
    expect(source).toContain('pathname.startsWith("/api/alert/")');
    expect(source).toContain("networkFirst");
  });

  it("provides a navigation fallback", () => {
    expect(source).toContain('caches.match("/offline.html")');
  });
});
