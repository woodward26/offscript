import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock("../../_shared/auth.js", () => ({ requireUser: mocks.requireUser }));
vi.mock("../../_shared/supabase.js", () => ({ createAdminClient: mocks.createAdminClient }));

import { handleAccountMe, onRequestGet } from "./me.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("account summary", () => {
  it("grants the first free credit idempotently and disables caching", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const from = vi.fn((table) => table === "credit_units" ? {
      select: () => ({ eq: () => ({ order: async () => ({ data: [
        { class: "free", status: "available", expires_at: null },
      ], error: null }) }) }),
    } : {
      select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [], error: null }) }) }) }),
    });
    const response = await handleAccountMe({
      user: { id: "user-1", email: "friend@example.com", isAdmin: false },
      admin: { rpc, from },
    });
    expect(rpc).toHaveBeenCalledWith("grant_initial_free_credit", { p_user: "user-1" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({ balance: { total: 1, free: 1 } });
  });

  it("returns the earliest available promotional credit expiration", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const select = vi.fn().mockReturnValue({
      eq: () => ({ order: async () => ({ data: [
        { class: "promotional", status: "available", expires_at: "2099-09-01T00:00:00.000Z" },
        { class: "paid", status: "available", expires_at: null },
        { class: "promotional", status: "available", expires_at: "2098-08-01T00:00:00.000Z" },
        { class: "promotional", status: "available", expires_at: "2020-01-01T00:00:00.000Z" },
      ], error: null }) }),
    });
    const trips = {
      select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [], error: null }) }) }) }),
    };
    const response = await handleAccountMe({
      user: { id: "user-1", email: "friend@example.com", isAdmin: false },
      admin: { rpc, from: vi.fn((table) => table === "credit_units" ? { select } : trips) },
    });

    expect(select).toHaveBeenCalledWith("class,status,expires_at");
    await expect(response.json()).resolves.toMatchObject({
      balance: {
        total: 3,
        promotional: 2,
        promotionalExpiresAt: "2098-08-01T00:00:00.000Z",
      },
    });
  });

  it("returns the newest owned trip revision state", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const from = vi.fn((table) => {
      if (table === "credit_units") {
        return {
          select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: async () => ({
                data: [{
                  id: "trip-1",
                  revisions_remaining: 2,
                  revision_deadline: "2026-08-08T00:00:00.000Z",
                }],
                error: null,
              }),
            }),
          }),
        }),
      };
    });

    const response = await handleAccountMe({
      user: { id: "user-1", email: "friend@example.com", isAdmin: false },
      admin: { rpc, from },
    });

    expect(from).toHaveBeenCalledWith("trips");
    await expect(response.json()).resolves.toMatchObject({
      activeTrip: {
        id: "trip-1",
        revisionsRemaining: 2,
        revisionDeadline: "2026-08-08T00:00:00.000Z",
      },
    });
  });

  it("normalizes an asynchronous account read failure without exposing details", async () => {
    mocks.requireUser.mockResolvedValue({
      id: "user-1", email: "friend@example.com", isAdmin: false,
    });
    mocks.createAdminClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({ data: null, error: new Error("database password leaked") }),
    });

    const response = await onRequestGet({
      request: new Request("https://offscript.test/api/account/me", {
        headers: { authorization: "Bearer token" },
      }),
      env: {},
    });

    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "ACCOUNT_UNAVAILABLE",
        message: "Account services are temporarily unavailable.",
      },
    });
  });

  it("redacts unexpected structured SDK errors", async () => {
    mocks.requireUser.mockRejectedValue({
      status: 500,
      code: "SDK_FAILURE",
      message: "SUPABASE_SERVICE_ROLE_KEY was rejected",
    });

    const response = await onRequestGet({
      request: new Request("https://offscript.test/api/account/me"),
      env: {},
    });

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "ACCOUNT_UNAVAILABLE",
        message: "Account services are temporarily unavailable.",
      },
    });
  });

  it("does not treat inherited object properties as safe error codes", async () => {
    mocks.requireUser.mockRejectedValue({ code: "__proto__" });

    const response = await onRequestGet({
      request: new Request("https://offscript.test/api/account/me"),
      env: {},
    });

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "ACCOUNT_UNAVAILABLE",
        message: "Account services are temporarily unavailable.",
      },
    });
  });

  it("preserves explicitly safe authentication errors", async () => {
    mocks.requireUser.mockRejectedValue({
      status: 401,
      code: "AUTH_REQUIRED",
      message: "Sign in to continue.",
    });

    const response = await onRequestGet({
      request: new Request("https://offscript.test/api/account/me"),
      env: {},
    });

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: { code: "AUTH_REQUIRED", message: "Sign in to continue." },
    });
  });
});
