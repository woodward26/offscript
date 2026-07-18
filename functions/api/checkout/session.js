import { requireUser } from "../../_shared/auth.js";
import { apiError, json, readJson } from "../../_shared/http.js";
import { launchGateError } from "../../_shared/launch.js";
import { createStripe, getPackage } from "../../_shared/stripe.js";
import { isTrustedStripeCheckoutUrl } from "../../../shared/checkout.js";

const safeAuthErrors = new Map([
  ["AUTH_REQUIRED", { status: 401, message: "Sign in to continue." }],
  ["AUTH_INVALID", { status: 401, message: "Your sign-in link has expired. Sign in again." }],
]);

function safeAuthError(error) {
  const expected = safeAuthErrors.get(error?.code);
  return expected && error.status === expected.status && error.message === expected.message;
}

function checkoutUnavailable() {
  return apiError(
    "CHECKOUT_UNAVAILABLE",
    "Checkout is temporarily unavailable. Please try again.",
    503,
  );
}

export async function onRequestPost({ request, env }) {
  const launchError = launchGateError(env, {
    flag: "LAUNCH_BILLING_ENABLED",
    code: "CHECKOUT_DISABLED",
    message: "Checkout is not available yet.",
  });
  if (launchError) return launchError;
  try {
    const user = await requireUser(request, env);
    const body = await readJson(request, 1_024);
    let selected;
    try {
      selected = getPackage(env, body?.packageKey);
    } catch (error) {
      if (error?.message === "UNKNOWN_PACKAGE") {
        return apiError("UNKNOWN_PACKAGE", "Choose an available trip package.", 400);
      }
      throw error;
    }

    const stripe = createStripe(env);
    const origin = new URL(request.url).origin;
    const checkout = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_creation: "always",
      line_items: [{ price: selected.priceId, quantity: 1 }],
      success_url: `${origin}/?checkout=success`,
      cancel_url: `${origin}/?checkout=cancelled`,
      client_reference_id: user.id,
      customer_email: user.email || undefined,
      metadata: {
        user_id: user.id,
        package_key: selected.key,
        quantity: String(selected.quantity),
        price_id: selected.priceId,
      },
      payment_intent_data: {
        metadata: { user_id: user.id, package_key: selected.key },
      },
    });

    if (!isTrustedStripeCheckoutUrl(checkout?.url)) return checkoutUnavailable();
    return json({ url: checkout.url });
  } catch (error) {
    if (safeAuthError(error)) return apiError(error.code, error.message, error.status);
    if (error?.code === "INVALID_JSON" || error?.code === "REQUEST_TOO_LARGE") {
      return apiError(
        error.code,
        error.code === "INVALID_JSON" ? "Invalid request body." : "Request body is too large.",
        error.status,
      );
    }
    return checkoutUnavailable();
  }
}
