import Stripe from "stripe";
import { getTripPackage } from "../../shared/tripPackages.js";

const priceEnvironmentKeys = Object.freeze({
  single: "STRIPE_PRICE_SINGLE",
  three: "STRIPE_PRICE_THREE",
  ten: "STRIPE_PRICE_TEN",
});

export function getPackage(env, key) {
  const value = getTripPackage(key);
  const priceId = env?.[priceEnvironmentKeys[key]];
  if (typeof priceId !== "string" || !/^price_[A-Za-z0-9]+$/.test(priceId)) {
    throw new Error("STRIPE_PRICE_NOT_CONFIGURED");
  }
  return { key: value.key, quantity: value.quantity, amount: value.amount, priceId };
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
