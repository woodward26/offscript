// @vitest-environment node
import { describe, expect, it } from "vitest";
import { getPackage } from "./stripe.js";

describe("Stripe package allow-list", () => {
  const env = {
    STRIPE_PRICE_SINGLE: "price_1",
    STRIPE_PRICE_THREE: "price_3",
    STRIPE_PRICE_TEN: "price_10",
  };

  it.each([
    ["single", 1, 499, "price_1"],
    ["three", 3, 1199, "price_3"],
    ["ten", 10, 2999, "price_10"],
  ])("maps %s", (key, quantity, amount, priceId) => {
    expect(getPackage(env, key)).toEqual({ key, quantity, amount, priceId });
  });

  it("rejects unknown packages", () => {
    expect(() => getPackage(env, "custom")).toThrow("UNKNOWN_PACKAGE");
  });

  it("fails closed when the approved Stripe price is not configured", () => {
    expect(() => getPackage({}, "single")).toThrow("STRIPE_PRICE_NOT_CONFIGURED");
  });
});
