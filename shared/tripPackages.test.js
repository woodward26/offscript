// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  TRIP_PACKAGE_CATALOG,
  TRIP_PACKAGE_LIST,
  formatUsd,
  getTripPackage,
} from "./tripPackages.js";

describe("provider-neutral trip package catalog", () => {
  it.each([
    ["single", 1, 499, false],
    ["three", 3, 1199, true],
    ["ten", 10, 2999, false],
  ])("defines %s once in cents", (key, quantity, amount, recommended) => {
    expect(getTripPackage(key)).toMatchObject({ key, quantity, amount, recommended });
  });

  it("is immutable and contains no Stripe environment or price identifiers", () => {
    expect(Object.isFrozen(TRIP_PACKAGE_CATALOG)).toBe(true);
    expect(Object.isFrozen(TRIP_PACKAGE_LIST)).toBe(true);
    expect(TRIP_PACKAGE_LIST.every(Object.isFrozen)).toBe(true);
    expect(JSON.stringify(TRIP_PACKAGE_CATALOG)).not.toMatch(/STRIPE_|price_/i);
  });

  it("rejects unknown keys and formats catalog cents consistently", () => {
    expect(() => getTripPackage("custom")).toThrow("UNKNOWN_PACKAGE");
    expect(formatUsd(499)).toBe("$4.99");
    expect(formatUsd(1199 / 3)).toBe("$4.00");
  });
});
