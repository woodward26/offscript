import { apiError, json } from "../../_shared/http.js";
import { createStripe, getPackage, verifyStripeEvent } from "../../_shared/stripe.js";
import { createAdminClient } from "../../_shared/supabase.js";

const maxWebhookBytes = 1_000_000;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class InvalidEventError extends Error {}

function invalidEvent(message = "Invalid webhook event.") {
  throw new InvalidEventError(message);
}

async function readRawBody(request) {
  const contentLength = request.headers.get("content-length");
  if (contentLength && /^\d+$/.test(contentLength) && Number(contentLength) > maxWebhookBytes) {
    throw Object.assign(new Error("Request too large"), { code: "REQUEST_TOO_LARGE" });
  }
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks = [];
  let byteLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > maxWebhookBytes) {
        await reader.cancel().catch(() => {});
        throw Object.assign(new Error("Request too large"), { code: "REQUEST_TOO_LARGE" });
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const rawBody = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    rawBody.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return rawBody;
}

function requireString(value) {
  if (typeof value !== "string" || !value) invalidEvent();
  return value;
}

function requireStripeId(value, prefix) {
  const id = typeof value === "string"
    ? value
    : (value && typeof value === "object" && !Array.isArray(value) ? value.id : null);
  if (typeof id !== "string" || !(new RegExp(`^${prefix}_[A-Za-z0-9]+$`)).test(id)) invalidEvent();
  return id;
}

function packageForCheckout(env, session) {
  const packageKey = requireString(session.metadata?.package_key);
  let selected;
  try { selected = getPackage(env, packageKey); }
  catch (error) {
    if (error?.message === "UNKNOWN_PACKAGE") invalidEvent();
    throw error;
  }
  const userId = requireString(session.metadata?.user_id);
  if (!uuidPattern.test(userId) || session.client_reference_id !== userId) invalidEvent();
  if (session.metadata?.quantity !== String(selected.quantity)) invalidEvent();
  if (session.metadata?.price_id !== selected.priceId) invalidEvent();
  if (session.amount_total !== selected.amount || session.currency !== "usd") invalidEvent();
  return { selected, userId };
}

async function processCheckout(admin, env, event) {
  const session = event.data?.object;
  if (!session || typeof session !== "object") invalidEvent();
  if (session.payment_status !== "paid") return false;
  const { selected, userId } = packageForCheckout(env, session);
  const sessionId = requireString(session.id);
  const paymentIntent = requireStripeId(session.payment_intent, "pi");
  const customerId = requireStripeId(session.customer, "cus");
  const { error } = await admin.rpc("grant_purchase_credits", {
    p_event: event.id,
    p_session: sessionId,
    p_user: userId,
    p_payment: paymentIntent,
    p_customer: customerId,
    p_price: selected.priceId,
    p_package: selected.key,
    p_quantity: selected.quantity,
    p_amount: selected.amount,
  });
  if (error) throw new Error("PURCHASE_GRANT_FAILED");
  return true;
}

async function findCheckoutSession(admin, paymentIntent) {
  const { data, error } = await admin
    .from("purchases")
    .select("checkout_session_id")
    .eq("payment_intent_id", paymentIntent)
    .limit(2);
  if (error || !Array.isArray(data) || data.length !== 1) {
    throw new Error(data?.length > 1 ? "AMBIGUOUS_PURCHASE" : "PURCHASE_NOT_READY");
  }
  return requireString(data[0]?.checkout_session_id);
}

async function processRefund(admin, event) {
  const charge = event.data?.object;
  if (!charge || typeof charge !== "object") invalidEvent();
  if (charge.refunded !== true) return false;
  if (!Number.isInteger(charge.amount) || !Number.isInteger(charge.amount_refunded)
    || charge.amount < 0 || charge.amount_refunded < charge.amount) invalidEvent();
  const paymentIntent = requireString(charge.payment_intent);
  const checkoutSessionId = await findCheckoutSession(admin, paymentIntent);
  const { error } = await admin.rpc("refund_purchase_credits", {
    p_event: event.id,
    p_session: checkoutSessionId,
  });
  if (error) throw new Error("PURCHASE_REFUND_FAILED");
  return true;
}

async function processEvent(admin, env, event) {
  requireString(event?.id);
  requireString(event?.type);
  if (event.type === "checkout.session.completed") return processCheckout(admin, env, event);
  if (event.type === "charge.refunded") return processRefund(admin, event);
  return false;
}

export async function onRequestPost({ request, env }) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return apiError("INVALID_SIGNATURE", "Invalid webhook signature.", 400);
  if (!env?.STRIPE_SECRET_KEY || !env?.STRIPE_WEBHOOK_SECRET) {
    return apiError("WEBHOOK_UNAVAILABLE", "Webhook processing is temporarily unavailable.", 500);
  }

  let rawBody;
  try { rawBody = await readRawBody(request); }
  catch {
    return apiError("REQUEST_TOO_LARGE", "Request body is too large.", 413);
  }

  let event;
  try {
    event = await verifyStripeEvent(
      createStripe(env), rawBody, signature, env.STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    return apiError("INVALID_SIGNATURE", "Invalid webhook signature.", 400);
  }

  try {
    requireString(event?.id);
    requireString(event?.type);
    if (event.type !== "checkout.session.completed" && event.type !== "charge.refunded") {
      return json({ received: true, handled: false });
    }
    const handled = await processEvent(createAdminClient(env), env, event);
    return json({ received: true, handled });
  } catch (error) {
    if (error instanceof InvalidEventError) {
      return apiError("INVALID_EVENT", "Invalid webhook event.", 400);
    }
    return apiError("WEBHOOK_PROCESSING_FAILED", "Webhook processing failed.", 500);
  }
}
