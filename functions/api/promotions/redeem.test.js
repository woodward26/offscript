// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  verifyTurnstile: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock("../../_shared/auth.js", () => ({ requireUser: mocks.requireUser }));
vi.mock("../../_shared/turnstile.js", () => ({ verifyTurnstile: mocks.verifyTurnstile }));
vi.mock("../../_shared/supabase.js", () => ({ createAdminClient: mocks.createAdminClient }));

import { onRequestPost } from "./redeem.js";

const env = {
  OFFSCRIPT_ENV: "test",
  LAUNCH_PROMOTIONS_ENABLED: "true",
  PROMO_CODE_SECRET: "a-secret-with-at-least-32-characters",
};
const now = new Date("2026-07-22T15:00:00Z");

function request(code = "OS-ABCD-2345", headers = {}) {
  return new Request("https://offscript.test/api/promotions/redeem", {
    method: "POST",
    headers: {
      authorization: "Bearer access-token",
      "content-type": "application/json",
      "x-turnstile-token": "fresh-human-token",
      "cf-connecting-ip": "203.0.113.7",
      ...headers,
    },
    body: JSON.stringify({ code }),
  });
}

function adminWithRpc(implementation) {
  return { rpc: vi.fn(implementation) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  mocks.requireUser.mockResolvedValue({ id: "user-1" });
  mocks.verifyTurnstile.mockResolvedValue(undefined);
});

describe("POST /api/promotions/redeem", () => {
  it.each([undefined, "false", "TRUE", "1", true])("fails closed for promotions flag value %j before authentication or verification", async (value) => {
    const response = await onRequestPost({
      request: request(),
      env: { ...env, LAUNCH_PROMOTIONS_ENABLED: value },
    });

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.verifyTurnstile).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toEqual({
      error: { code: "PROMOTIONS_DISABLED", message: "Promotions are not available yet." },
    });
  });

  it("authenticates and verifies a human before recording a trusted account/IP attempt", async () => {
    const admin = adminWithRpc(async (name) => {
      if (name === "ensure_promotion_week") return { data: [{ revision: 0, active: true }], error: null };
      if (name === "claim_promotion_attempt") return { data: true, error: null };
      return { data: null, error: null };
    });
    mocks.createAdminClient.mockReturnValue(admin);
    const req = request("not-a-code");

    const response = await onRequestPost({ request: req, env });

    expect(mocks.requireUser).toHaveBeenCalledWith(req, env);
    expect(mocks.verifyTurnstile).toHaveBeenCalledWith(req, env, "fresh-human-token");
    expect(admin.rpc).toHaveBeenCalledWith("claim_promotion_attempt", expect.objectContaining({
      p_user: "user-1",
      p_ip_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      p_now: now.toISOString(),
    }));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "PROMO_INVALID" } });
  });

  it("redeems exactly three 90-day credits through the atomic database RPC", async () => {
    const { derivePromoCode } = await import("../../_shared/promotions.js");
    const code = await derivePromoCode(env.PROMO_CODE_SECRET, "2026-07-20", 0);
    const admin = adminWithRpc(async (name) => {
      if (name === "ensure_promotion_week") return { data: [{ revision: 0, active: true }], error: null };
      if (name === "claim_promotion_attempt") return { data: true, error: null };
      if (name === "redeem_promotion") return { data: 3, error: null };
      throw new Error(`Unexpected RPC ${name}`);
    });
    mocks.createAdminClient.mockReturnValue(admin);

    const response = await onRequestPost({ request: request(code), env });

    expect(admin.rpc).toHaveBeenCalledWith("redeem_promotion", {
      p_user: "user-1",
      p_week: "2026-07-20",
      p_expires: "2026-10-20T15:00:00.000Z",
      p_expected_revision: 0,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      tripsAdded: 3,
      expiresAt: "2026-10-20T15:00:00.000Z",
    });
  });

  it("cannot grant a code validated before an emergency rotation commits", async () => {
    const { derivePromoCode } = await import("../../_shared/promotions.js");
    const validatedRevision = 4;
    const activeCode = await derivePromoCode(env.PROMO_CODE_SECRET, "2026-07-20", validatedRevision);
    let committedRevision = validatedRevision;
    const admin = adminWithRpc(async (name, args) => {
      if (name === "ensure_promotion_week") {
        return { data: [{ revision: validatedRevision, active: true }], error: null };
      }
      if (name === "claim_promotion_attempt") {
        committedRevision += 1;
        return { data: true, error: null };
      }
      if (name === "redeem_promotion") {
        expect(args.p_expected_revision).toBe(validatedRevision);
        expect(committedRevision).toBe(validatedRevision + 1);
        return { data: null, error: { message: "promotion_invalid" } };
      }
      throw new Error(`Unexpected RPC ${name}`);
    });
    mocks.createAdminClient.mockReturnValue(admin);

    const response = await onRequestPost({ request: request(activeCode), env });
    const body = await response.text();

    expect(response.status).toBe(400);
    expect(JSON.parse(body).error).toEqual({
      code: "PROMO_INVALID",
      message: "That code is not valid for this week.",
    });
    expect(body).not.toContain(activeCode);
  });

  it("stops after five account/IP attempts without checking the code", async () => {
    const admin = adminWithRpc(async (name) => {
      if (name === "ensure_promotion_week") return { data: [{ revision: 0, active: true }], error: null };
      if (name === "claim_promotion_attempt") return { data: false, error: null };
      throw new Error("redemption must not run");
    });
    mocks.createAdminClient.mockReturnValue(admin);

    const response = await onRequestPost({ request: request(), env });

    expect(response.status).toBe(429);
    expect(admin.rpc).not.toHaveBeenCalledWith("redeem_promotion", expect.anything());
    await expect(response.json()).resolves.toMatchObject({ error: { code: "PROMO_RATE_LIMITED" } });
  });

  it("fails closed when a trusted Cloudflare client address is unavailable", async () => {
    mocks.createAdminClient.mockReturnValue(adminWithRpc());
    const response = await onRequestPost({
      request: request(undefined, { "cf-connecting-ip": "" }),
      env: { ...env, OFFSCRIPT_ENV: "production" },
    });
    expect(response.status).toBe(503);
  });

  it("fails closed when promotion secrets are missing", async () => {
    mocks.createAdminClient.mockReturnValue(adminWithRpc());
    const response = await onRequestPost({
      request: request(),
      env: { OFFSCRIPT_ENV: "test", LAUNCH_PROMOTIONS_ENABLED: "true" },
    });
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "PROMO_UNAVAILABLE" } });
  });

  it.each([
    ["promotion_disabled", "PROMO_DISABLED", 409],
    ["promotion_full", "PROMO_FULL", 409],
    ["promotion_already_used", "PROMO_ALREADY_USED", 409],
    ["promotion_expired", "PROMO_EXPIRED", 409],
  ])("maps %s without returning the active code", async (databaseMessage, code, status) => {
    const { derivePromoCode } = await import("../../_shared/promotions.js");
    const activeCode = await derivePromoCode(env.PROMO_CODE_SECRET, "2026-07-20", 0);
    const admin = adminWithRpc(async (name) => {
      if (name === "ensure_promotion_week") return { data: [{ revision: 0, active: true }], error: null };
      if (name === "claim_promotion_attempt") return { data: true, error: null };
      return { data: null, error: { message: databaseMessage } };
    });
    mocks.createAdminClient.mockReturnValue(admin);

    const response = await onRequestPost({ request: request(activeCode), env });
    const body = await response.text();

    expect(response.status).toBe(status);
    expect(JSON.parse(body).error.code).toBe(code);
    expect(body).not.toContain(activeCode);
  });

  it("redacts unexpected errors and secrets", async () => {
    const admin = adminWithRpc(async () => { throw new Error(`leak ${env.PROMO_CODE_SECRET}`); });
    mocks.createAdminClient.mockReturnValue(admin);
    const response = await onRequestPost({ request: request(), env });
    const body = await response.text();
    expect(response.status).toBe(503);
    expect(body).not.toContain(env.PROMO_CODE_SECRET);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
