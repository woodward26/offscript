// @vitest-environment node
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createStripe: vi.fn(),
  verifyStripeEvent: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock("../../_shared/stripe.js", async (importOriginal) => ({
  ...(await importOriginal()),
  createStripe: mocks.createStripe,
  verifyStripeEvent: mocks.verifyStripeEvent,
}));
vi.mock("../../_shared/supabase.js", () => ({ createAdminClient: mocks.createAdminClient }));

import { onRequestPost } from "./webhook.js";

const webhookSource = readFileSync(new URL("./webhook.js", import.meta.url), "utf8");

const env = {
  STRIPE_SECRET_KEY: "sk_test_server_only",
  STRIPE_WEBHOOK_SECRET: "whsec_server_only",
  STRIPE_PRICE_SINGLE: "price_1",
  STRIPE_PRICE_THREE: "price_3",
  STRIPE_PRICE_TEN: "price_10",
};
const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function webhookRequest(rawBody = '{ "event": true }', signature = "signed-payload") {
  const headers = { "content-type": "application/json" };
  if (signature) headers["stripe-signature"] = signature;
  return new Request("https://offscript.test/api/stripe/webhook", {
    method: "POST",
    headers,
    body: rawBody,
  });
}

function streamingWebhookRequest(chunks, headers = {}, close = true) {
  const cancel = vi.fn();
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      if (close) controller.close();
    },
    cancel,
  });
  const request = new Request("https://offscript.test/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": "signed-payload", ...headers },
    body,
    duplex: "half",
  });
  request.text = vi.fn(() => { throw new Error("request.text must not be used"); });
  return { request, cancel };
}

function checkoutEvent(overrides = {}) {
  return {
    id: "evt_checkout_1",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_1",
        payment_status: "paid",
        payment_intent: "pi_1",
        customer: "cus_1",
        amount_total: 1199,
        currency: "usd",
        client_reference_id: userId,
        metadata: { user_id: userId, package_key: "three", quantity: "3", price_id: "price_3" },
        ...overrides,
      },
    },
  };
}

function refundEvent(overrides = {}) {
  return {
    id: "evt_refund_1",
    type: "charge.refunded",
    data: {
      object: {
        id: "ch_1",
        payment_intent: "pi_1",
        amount: 1199,
        amount_refunded: 1199,
        refunded: true,
        ...overrides,
      },
    },
  };
}

function purchaseLookup(rows) {
  const limit = vi.fn().mockResolvedValue({ data: rows, error: null });
  const eq = vi.fn().mockReturnValue({ limit });
  const select = vi.fn().mockReturnValue({ eq });
  return { from: vi.fn().mockReturnValue({ select }), eq, limit };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createStripe.mockReturnValue({ marker: "stripe-client" });
});

describe("POST /api/stripe/webhook", () => {
  it("declares each supported event once in its dispatcher", () => {
    expect(webhookSource.match(/"checkout\.session\.completed"/g)).toHaveLength(1);
    expect(webhookSource.match(/"charge\.refunded"/g)).toHaveLength(1);
  });

  it("verifies the exact raw body before processing a paid checkout", async () => {
    const raw = '{\n  "id": "evt_checkout_1"\n}';
    const event = checkoutEvent();
    const rpc = vi.fn().mockResolvedValue({ data: 3, error: null });
    mocks.verifyStripeEvent.mockResolvedValue(event);
    mocks.createAdminClient.mockReturnValue({ rpc });

    const response = await onRequestPost({ request: webhookRequest(raw), env });

    const verifiedBytes = mocks.verifyStripeEvent.mock.calls[0][1];
    expect(verifiedBytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(verifiedBytes)).toBe(raw);
    expect(mocks.verifyStripeEvent).toHaveBeenCalledWith(
      { marker: "stripe-client" }, verifiedBytes, "signed-payload", "whsec_server_only",
    );
    expect(rpc).toHaveBeenCalledWith("grant_purchase_credits", {
      p_event: "evt_checkout_1",
      p_session: "cs_1",
      p_user: userId,
      p_payment: "pi_1",
      p_customer: "cus_1",
      p_price: "price_3",
      p_package: "three",
      p_quantity: 3,
      p_amount: 1199,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("accepts a validated expanded Stripe customer object", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 3, error: null });
    mocks.verifyStripeEvent.mockResolvedValue(checkoutEvent({ customer: { id: "cus_expanded1" } }));
    mocks.createAdminClient.mockReturnValue({ rpc });
    const response = await onRequestPost({ request: webhookRequest(), env });
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("grant_purchase_credits", expect.objectContaining({
      p_customer: "cus_expanded1",
      p_price: "price_3",
    }));
  });

  it("returns 200 when the grant RPC reports an already-processed event", async () => {
    mocks.verifyStripeEvent.mockResolvedValue(checkoutEvent());
    mocks.createAdminClient.mockReturnValue({ rpc: vi.fn().mockResolvedValue({ data: 0, error: null }) });
    const response = await onRequestPost({ request: webhookRequest(), env });
    expect(response.status).toBe(200);
  });

  it("acknowledges unsupported signed events without requiring database access", async () => {
    mocks.verifyStripeEvent.mockResolvedValue({
      id: "evt_customer_1",
      type: "customer.updated",
      data: { object: { id: "cus_1" } },
    });
    mocks.createAdminClient.mockImplementation(() => { throw new Error("database is offline"); });
    const response = await onRequestPost({ request: webhookRequest(), env });
    expect(response.status).toBe(200);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toEqual({ received: true, handled: false });
  });

  it.each([
    ["amount", { amount_total: 1200 }],
    ["currency", { currency: "cad" }],
    ["quantity", { metadata: { user_id: userId, package_key: "three", quantity: "10", price_id: "price_3" } }],
    ["price", { metadata: { user_id: userId, package_key: "three", quantity: "3", price_id: "price_evil" } }],
    ["customer missing", { customer: null }],
    ["customer string", { customer: "cus_1/../evil" }],
    ["customer object", { customer: { id: "customer_not_stripe" } }],
    ["owner", { client_reference_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }],
    ["payment intent", { payment_intent: null }],
  ])("rejects checkout %s tampering", async (_label, override) => {
    const rpc = vi.fn();
    mocks.verifyStripeEvent.mockResolvedValue(checkoutEvent(override));
    mocks.createAdminClient.mockReturnValue({ rpc });
    const response = await onRequestPost({ request: webhookRequest(), env });
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("acknowledges an unpaid checkout without granting credits", async () => {
    const rpc = vi.fn();
    mocks.verifyStripeEvent.mockResolvedValue(checkoutEvent({ payment_status: "unpaid" }));
    mocks.createAdminClient.mockReturnValue({ rpc });
    const response = await onRequestPost({ request: webhookRequest(), env });
    expect(response.status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refunds the single unambiguous purchase for a fully refunded charge", async () => {
    const lookup = purchaseLookup([{ checkout_session_id: "cs_1" }]);
    const rpc = vi.fn().mockResolvedValue({ data: "refunded", error: null });
    mocks.verifyStripeEvent.mockResolvedValue(refundEvent());
    mocks.createAdminClient.mockReturnValue({ ...lookup, rpc });

    const response = await onRequestPost({ request: webhookRequest(), env });

    expect(lookup.from).toHaveBeenCalledWith("purchases");
    expect(lookup.eq).toHaveBeenCalledWith("payment_intent_id", "pi_1");
    expect(lookup.limit).toHaveBeenCalledWith(2);
    expect(rpc).toHaveBeenCalledWith("refund_purchase_credits", {
      p_event: "evt_refund_1",
      p_session: "cs_1",
    });
    expect(response.status).toBe(200);
  });

  it("retries a refund that arrives before its purchase", async () => {
    mocks.verifyStripeEvent.mockResolvedValue(refundEvent());
    mocks.createAdminClient.mockReturnValue({ ...purchaseLookup([]), rpc: vi.fn() });
    const response = await onRequestPost({ request: webhookRequest(), env });
    expect(response.status).toBe(500);
  });

  it("fails closed when a payment intent matches multiple purchases", async () => {
    const rpc = vi.fn();
    mocks.verifyStripeEvent.mockResolvedValue(refundEvent());
    mocks.createAdminClient.mockReturnValue({
      ...purchaseLookup([{ checkout_session_id: "cs_1" }, { checkout_session_id: "cs_2" }]),
      rpc,
    });
    const response = await onRequestPost({ request: webhookRequest(), env });
    expect(response.status).toBe(500);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("ignores partial refunds until the charge is fully refunded", async () => {
    const rpc = vi.fn();
    const from = vi.fn();
    mocks.verifyStripeEvent.mockResolvedValue(refundEvent({ refunded: false, amount_refunded: 500 }));
    mocks.createAdminClient.mockReturnValue({ from, rpc });
    const response = await onRequestPost({ request: webhookRequest(), env });
    expect(response.status).toBe(200);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects missing and invalid signatures without exposing details", async () => {
    let response = await onRequestPost({ request: webhookRequest("{}", ""), env });
    expect(response.status).toBe(400);
    expect(mocks.verifyStripeEvent).not.toHaveBeenCalled();

    mocks.verifyStripeEvent.mockRejectedValue(new Error("signature mismatch for whsec_secret"));
    response = await onRequestPost({ request: webhookRequest(), env });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: { code: "INVALID_SIGNATURE", message: "Invalid webhook signature." },
    });
  });

  it("streams multibyte payload bytes exactly without calling request.text", async () => {
    const bytes = new TextEncoder().encode("AéB");
    const { request } = streamingWebhookRequest([
      bytes.slice(0, 2),
      bytes.slice(2, 3),
      bytes.slice(3),
    ]);
    mocks.verifyStripeEvent.mockResolvedValue({ id: "evt_other", type: "customer.updated", data: { object: {} } });
    const response = await onRequestPost({ request, env });
    expect(response.status).toBe(200);
    expect(request.text).not.toHaveBeenCalled();
    expect([...mocks.verifyStripeEvent.mock.calls[0][1]]).toEqual([...bytes]);
  });

  it("accepts an exact 1 MB streamed body with no Content-Length", async () => {
    const bytes = new Uint8Array(1_000_000).fill(97);
    const { request } = streamingWebhookRequest([bytes.slice(0, 600_000), bytes.slice(600_000)]);
    mocks.verifyStripeEvent.mockResolvedValue({ id: "evt_other", type: "customer.updated", data: { object: {} } });
    const response = await onRequestPost({ request, env });
    expect(response.status).toBe(200);
    expect(mocks.verifyStripeEvent.mock.calls[0][1]).toHaveLength(1_000_000);
  });

  it.each([
    ["missing", {}],
    ["lying", { "content-length": "1" }],
  ])("rejects an over-limit streamed body with %s Content-Length", async (_label, headers) => {
    const first = new Uint8Array(600_000);
    const second = new Uint8Array(400_001);
    const { request, cancel } = streamingWebhookRequest([first, second], headers, false);
    const response = await onRequestPost({ request, env });
    expect(response.status).toBe(413);
    expect(mocks.verifyStripeEvent).not.toHaveBeenCalled();
    expect(request.text).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
  });
});
