// @vitest-environment node
import { describe, expect, it } from "vitest";
import { isTrustedStripeCheckoutUrl } from "./checkout.js";

describe("Stripe Checkout URL admission", () => {
  it.each([
    "https://checkout.stripe.com/c/pay_123",
    "https://CHECKOUT.STRIPE.COM/c/pay_123?prefilled_email=a%40b.test",
    "https://checkout.stripe.com:443/c/pay_123",
  ])("accepts the exact Stripe Checkout HTTPS origin: %s", (url) => {
    expect(isTrustedStripeCheckoutUrl(url)).toBe(true);
  });

  it.each([
    "http://checkout.stripe.com/c/pay_123",
    "https://checkout.stripe.com.evil.test/c/pay_123",
    "https://evilcheckout.stripe.com/c/pay_123",
    "https://checkout.stripe.com@evil.test/c/pay_123",
    "https://user@checkout.stripe.com/c/pay_123",
    "https://checkout.stripe.com:444/c/pay_123",
    "https://evil.test/?next=https://checkout.stripe.com/c/pay_123",
    "//checkout.stripe.com/c/pay_123",
    "not a url",
    null,
  ])("rejects deceptive or unsafe checkout URL: %s", (url) => {
    expect(isTrustedStripeCheckoutUrl(url)).toBe(false);
  });
});
