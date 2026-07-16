import Stripe from "stripe";

const definitions = Object.freeze({
  single: Object.freeze({ quantity: 1, amount: 499, envKey: "STRIPE_PRICE_SINGLE" }),
  three: Object.freeze({ quantity: 3, amount: 1199, envKey: "STRIPE_PRICE_THREE" }),
  ten: Object.freeze({ quantity: 10, amount: 2999, envKey: "STRIPE_PRICE_TEN" }),
});

export function getPackage(env, key) {
  const value = Object.prototype.hasOwnProperty.call(definitions, key) ? definitions[key] : null;
  if (!value) throw new Error("UNKNOWN_PACKAGE");
  const priceId = env?.[value.envKey];
  if (!priceId) throw new Error("STRIPE_PRICE_NOT_CONFIGURED");
  return { key, quantity: value.quantity, amount: value.amount, priceId };
}

export function createStripe(env) {
  if (!env?.STRIPE_SECRET_KEY) throw new Error("STRIPE_NOT_CONFIGURED");
  return new Stripe(env.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });
}

export function verifyStripeEvent(stripe, rawBody, signature, webhookSecret) {
  return stripe.webhooks.constructEventAsync(
    rawBody,
    signature,
    webhookSecret,
    undefined,
    Stripe.createSubtleCryptoProvider(),
  );
}
