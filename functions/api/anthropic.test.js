// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => vi.unstubAllGlobals());

describe("anthropic proxy", () => {
  it("uses request and env for Turnstile verification", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ content: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await onRequestPost({
      request: makeRequest(undefined, { "x-turnstile-token": "human" }),
      env: makeEnv({ TURNSTILE_SECRET: "secret" }),
    });

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 503 when the API key or KV binding is missing", async () => {
    const response = await onRequestPost({ request: makeRequest(), env: {} });
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: { message: "OffScript is not configured yet." },
    });
  });

  it("rejects empty messages", async () => {
    const response = await onRequestPost({ request: makeRequest({ messages: [] }), env: makeEnv() });
    expect(response.status).toBe(400);
  });
});
