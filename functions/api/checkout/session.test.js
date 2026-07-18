// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  createStripe: vi.fn(),
}));

vi.mock("../../_shared/auth.js", () => ({ requireUser: mocks.requireUser }));
vi.mock("../../_shared/stripe.js", async (importOriginal) => ({
  ...(await importOriginal()),
  createStripe: mocks.createStripe,
}));

import { onRequestPost } from "./session.js";

const env = {
  LAUNCH_BILLING_ENABLED: "true",
  STRIPE_SECRET_KEY: "sk_test_server_only",
  STRIPE_PRICE_SINGLE: "price_1",
  STRIPE_PRICE_THREE: "price_3",
  STRIPE_PRICE_TEN: "price_10",
};

function checkoutRequest(body, headers = {}) {
  return new Request("https://offscript.test/api/checkout/session", {
    method: "POST",
    headers: {
      authorization: "Bearer access-token",
      "content-type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "traveler@example.com" });
});

describe("POST /api/checkout/session", () => {
  it.each([undefined, "false", "TRUE", "1", true])("fails closed for billing flag value %j before authentication or Stripe", async (value) => {
    const response = await onRequestPost({
      request: checkoutRequest({ packageKey: "single" }),
      env: { ...env, LAUNCH_BILLING_ENABLED: value },
    });

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createStripe).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toEqual({
      error: { code: "CHECKOUT_DISABLED", message: "Checkout is not available yet." },
    });
  });

  it("creates an authenticated approved checkout without restricting dynamic payment methods", async () => {
    const create = vi.fn().mockResolvedValue({ url: "https://checkout.stripe.com/c/pay_123" });
    mocks.createStripe.mockReturnValue({ checkout: { sessions: { create } } });
    const request = checkoutRequest({ packageKey: "three" });

    const response = await onRequestPost({ request, env });

    expect(mocks.requireUser).toHaveBeenCalledWith(request, env);
    expect(create).toHaveBeenCalledWith({
      mode: "payment",
      customer_creation: "always",
      line_items: [{ price: "price_3", quantity: 1 }],
      success_url: "https://offscript.test/?checkout=success",
      cancel_url: "https://offscript.test/?checkout=cancelled",
      client_reference_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      customer_email: "traveler@example.com",
      metadata: {
        user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        package_key: "three",
        quantity: "3",
        price_id: "price_3",
      },
      payment_intent_data: {
        metadata: {
          user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          package_key: "three",
        },
      },
    });
    expect(create.mock.calls[0][0]).not.toHaveProperty("payment_method_types");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ url: "https://checkout.stripe.com/c/pay_123" });
  });

  it("rejects unknown packages before creating a Stripe session", async () => {
    const create = vi.fn();
    mocks.createStripe.mockReturnValue({ checkout: { sessions: { create } } });
    const response = await onRequestPost({ request: checkoutRequest({ packageKey: "custom" }), env });
    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({ error: { code: "UNKNOWN_PACKAGE" } });
  });

  it("preserves safe authentication failures", async () => {
    mocks.requireUser.mockRejectedValue({
      status: 401,
      code: "AUTH_REQUIRED",
      message: "Sign in to continue.",
    });
    const response = await onRequestPost({ request: checkoutRequest({ packageKey: "single" }), env });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: { code: "AUTH_REQUIRED", message: "Sign in to continue." },
    });
  });

  it("redacts Stripe failures and does not cache them", async () => {
    mocks.createStripe.mockReturnValue({
      checkout: { sessions: { create: vi.fn().mockRejectedValue(new Error("sk_live_secret leaked")) } },
    });
    const response = await onRequestPost({ request: checkoutRequest({ packageKey: "single" }), env });
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      error: { code: "CHECKOUT_UNAVAILABLE", message: "Checkout is temporarily unavailable. Please try again." },
    });
  });

  it("fails closed when Stripe does not return a hosted checkout URL", async () => {
    mocks.createStripe.mockReturnValue({ checkout: { sessions: { create: vi.fn().mockResolvedValue({ url: null }) } } });
    const response = await onRequestPost({ request: checkoutRequest({ packageKey: "ten" }), env });
    expect(response.status).toBe(503);
  });

  it.each([
    "http://checkout.stripe.com/c/pay_123",
    "https://checkout.stripe.com.evil.test/c/pay_123",
    "https://checkout.stripe.com@evil.test/c/pay_123",
    "https://user@checkout.stripe.com/c/pay_123",
    "https://checkout.stripe.com:444/c/pay_123",
  ])("rejects an unsafe Stripe response URL: %s", async (url) => {
    mocks.createStripe.mockReturnValue({
      checkout: { sessions: { create: vi.fn().mockResolvedValue({ url }) } },
    });
    const response = await onRequestPost({ request: checkoutRequest({ packageKey: "single" }), env });
    expect(response.status).toBe(503);
  });
});
