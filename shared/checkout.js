const stripeCheckoutHostname = "checkout.stripe.com";

export function isTrustedStripeCheckoutUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:"
      && parsed.hostname === stripeCheckoutHostname
      && parsed.port === ""
      && parsed.username === ""
      && parsed.password === "";
  } catch {
    return false;
  }
}
