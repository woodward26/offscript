// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  createAdminClient: vi.fn(),
  authorizeJobCall: vi.fn(),
}));

vi.mock("../_shared/auth.js", () => ({ requireUser: mocks.requireUser }));
vi.mock("../_shared/supabase.js", () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock("../_shared/planning.js", () => ({ authorizeJobCall: mocks.authorizeJobCall }));

import { onRequestPost } from "./anthropic.js";

const makeRequest = (body = { messages: [{ role: "user", content: "hello" }] }, headers = {}) =>
  new Request("https://offscript.test/api/anthropic", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const makeEnv = (overrides = {}) => ({
  ANTHROPIC_API_KEY: "test-key",
  TRIPS: {
    get: vi.fn().mockResolvedValue(null),
    put: vi.fn().mockResolvedValue(undefined),
  },
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "user-1" });
  mocks.createAdminClient.mockReturnValue({ rpc: vi.fn() });
  mocks.authorizeJobCall.mockResolvedValue(undefined);
});

afterEach(() => vi.unstubAllGlobals());

describe("anthropic proxy", () => {
  it("rejects provider calls without authentication", async () => {
    mocks.requireUser.mockRejectedValue({
      status: 401, code: "AUTH_REQUIRED", message: "Sign in to continue.",
    });

    const response = await onRequestPost({ request: makeRequest(), env: makeEnv() });

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "AUTH_REQUIRED" } });
  });

  it("rejects provider calls without a planning job", async () => {
    const response = await onRequestPost({
      request: makeRequest(undefined, { authorization: "Bearer access-token" }),
      env: makeEnv(),
    });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "JOB_REQUIRED" } });
  });

  it("authorizes one job call before rate limiting and upstream fetch", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ content: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await onRequestPost({
      request: makeRequest(undefined, {
        authorization: "Bearer access-token",
        "x-planning-job": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
      env: makeEnv(),
    });

    expect(response.status).toBe(200);
    expect(mocks.authorizeJobCall).toHaveBeenCalledWith(
      mocks.createAdminClient.mock.results[0].value,
      "user-1",
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 503 when the API key or KV binding is missing", async () => {
    const response = await onRequestPost({
      request: makeRequest(undefined, {
        authorization: "Bearer access-token",
        "x-planning-job": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
      env: {},
    });
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: { message: "OffScript is not configured yet." },
    });
  });

  it("rejects empty messages", async () => {
    const response = await onRequestPost({
      request: makeRequest({ messages: [] }, {
        authorization: "Bearer access-token",
        "x-planning-job": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
      env: makeEnv(),
    });
    expect(response.status).toBe(400);
  });
});
