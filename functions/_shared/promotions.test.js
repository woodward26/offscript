// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  derivePromoCode,
  easternWeekKey,
  isPromoCode,
  normalizePromoCode,
  safeCodeEqual,
} from "./promotions.js";

describe("weekly promotions", () => {
  it("changes at Eastern Monday midnight during daylight time", () => {
    expect(easternWeekKey(new Date("2026-07-20T03:59:59Z"))).toBe("2026-07-13");
    expect(easternWeekKey(new Date("2026-07-20T04:00:00Z"))).toBe("2026-07-20");
  });

  it("changes at Eastern Monday midnight during standard time", () => {
    expect(easternWeekKey(new Date("2026-11-09T04:59:59Z"))).toBe("2026-11-02");
    expect(easternWeekKey(new Date("2026-11-09T05:00:00Z"))).toBe("2026-11-09");
  });

  it("derives stable revision-specific codes", async () => {
    const secret = "a-secret-with-at-least-32-characters";
    const first = await derivePromoCode(secret, "2026-07-20", 0);
    const same = await derivePromoCode(secret, "2026-07-20", 0);
    const rotated = await derivePromoCode(secret, "2026-07-20", 1);
    expect(first).toMatch(/^OS-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(same).toBe(first);
    expect(rotated).not.toBe(first);
  });

  it("fails closed on weak derivation configuration", async () => {
    await expect(derivePromoCode("too-short", "2026-07-20", 0))
      .rejects.toThrow("PROMO_SECRET_TOO_SHORT");
  });

  it("normalizes only a fixed, unambiguous code format", () => {
    expect(normalizePromoCode("  os-abcd-2345  ")).toBe("OS-ABCD-2345");
    expect(isPromoCode("OS-ABCD-2345")).toBe(true);
    expect(isPromoCode("OS-ABCI-2345")).toBe(false);
    expect(isPromoCode("OS-ABCD 2345")).toBe(false);
  });

  it("compares normalized fixed-format codes without exposing mismatch position", () => {
    expect(safeCodeEqual("OS-ABCD-2345", "OS-ABCD-2345")).toBe(true);
    expect(safeCodeEqual("OS-ABCD-2345", "OS-ZBCD-2345")).toBe(false);
    expect(() => safeCodeEqual("short", "OS-ABCD-2345")).toThrow("PROMO_CODE_FORMAT");
  });
});
