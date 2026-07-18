// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  requireAdmin: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock("../../../_shared/auth.js", () => ({
  requireUser: mocks.requireUser,
  requireAdmin: mocks.requireAdmin,
}));
vi.mock("../../../_shared/supabase.js", () => ({ createAdminClient: mocks.createAdminClient }));

import { onRequestGet } from "./current.js";
import { onRequestPost as rotate } from "./rotate.js";
import { onRequestPost as setActive } from "./disable.js";

const env = {
  LAUNCH_PROMOTIONS_ENABLED: "true",
  PROMO_CODE_SECRET: "a-secret-with-at-least-32-characters",
};

function request(path, body) {
  return new Request(`https://offscript.test${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: "Bearer admin-token", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-22T15:00:00Z"));
  const adminUser = { id: "admin-1", isAdmin: true };
  mocks.requireUser.mockResolvedValue(adminUser);
  mocks.requireAdmin.mockReturnValue(adminUser);
});

describe("promotion administration APIs", () => {
  it.each([undefined, "false", "TRUE", "1", true])("blocks promotion mutations for flag value %j before admin or database work", async (value) => {
    const disabledEnv = { ...env, LAUNCH_PROMOTIONS_ENABLED: value };
    const rotateResponse = await rotate({ request: request("/api/admin/promotions/rotate", {}), env: disabledEnv });
    const activeResponse = await setActive({ request: request("/api/admin/promotions/disable", { active: false }), env: disabledEnv });

    for (const response of [rotateResponse, activeResponse]) {
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      await expect(response.clone().json()).resolves.toEqual({
        error: { code: "PROMOTIONS_DISABLED", message: "Promotion changes are not available yet." },
      });
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("returns the current authorized code and never caches it", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ revision: 2, active: true, redemption_count: 7, redemption_limit: 25 }], error: null,
    });
    mocks.createAdminClient.mockReturnValue({ rpc });
    const req = request("/api/admin/promotions/current");

    const response = await onRequestGet({ request: req, env });

    expect(mocks.requireUser).toHaveBeenCalledWith(req, env);
    expect(mocks.requireAdmin).toHaveBeenCalledWith(expect.objectContaining({ id: "admin-1" }));
    expect(rpc).toHaveBeenCalledWith("ensure_promotion_week", { p_week: "2026-07-20" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({
      weekKey: "2026-07-20", revision: 2, active: true, usedCount: 7, limit: 25,
      code: expect.stringMatching(/^OS-/),
      codeExpiresAt: "2026-07-27T04:00:00.000Z",
    });
  });

  it("rotates through a transactionally audited RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ revision: 3, active: true, redemption_count: 7, redemption_limit: 25 }], error: null,
    });
    mocks.createAdminClient.mockReturnValue({ rpc });

    const response = await rotate({ request: request("/api/admin/promotions/rotate", {}), env });

    expect(rpc).toHaveBeenCalledWith("rotate_promotion_week", {
      p_actor: "admin-1", p_week: "2026-07-20",
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ revision: 3 });
  });

  it.each([true, false])("sets active=%s through a transactionally audited RPC", async (active) => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ revision: 2, active, redemption_count: 7, redemption_limit: 25 }], error: null,
    });
    mocks.createAdminClient.mockReturnValue({ rpc });

    const response = await setActive({
      request: request("/api/admin/promotions/disable", { active }), env,
    });

    expect(rpc).toHaveBeenCalledWith("set_promotion_active", {
      p_actor: "admin-1", p_week: "2026-07-20", p_active: active,
    });
    expect(response.status).toBe(200);
  });

  it("rejects malformed state changes before the database", async () => {
    const rpc = vi.fn();
    mocks.createAdminClient.mockReturnValue({ rpc });
    const response = await setActive({
      request: request("/api/admin/promotions/disable", { active: "yes" }), env,
    });
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed for a non-admin and never returns a code", async () => {
    mocks.requireAdmin.mockImplementation(() => {
      throw { status: 403, code: "ADMIN_REQUIRED", message: "Administrator access required." };
    });
    const response = await onRequestGet({ request: request("/api/admin/promotions/current"), env });
    expect(response.status).toBe(403);
    expect((await response.text())).not.toContain("OS-");
  });

  it("redacts configuration and database failures", async () => {
    mocks.createAdminClient.mockReturnValue({
      rpc: vi.fn().mockRejectedValue(new Error("service role leak")),
    });
    const response = await onRequestGet({ request: request("/api/admin/promotions/current"), env });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("service role");
  });
});
