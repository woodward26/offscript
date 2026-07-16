import { describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "./turnstile.js";

describe("verifyTurnstile", () => {
  const request = new Request("https://offscript.test", {
    headers: { "cf-connecting-ip": "203.0.113.7" },
  });
  const env = { TURNSTILE_SECRET: "server-secret" };

  it("fails closed when the secret is missing in production", async () => {
    await expect(verifyTurnstile(request, {}, "one-time-token", vi.fn()))
      .rejects.toMatchObject({ status: 503, code: "HUMAN_CHECK_UNAVAILABLE" });
  });

  it.each(["local", "test"])("permits an explicit %s environment bypass", async (environment) => {
    const fetchImpl = vi.fn();

    await expect(verifyTurnstile(request, { OFFSCRIPT_ENV: environment }, "", fetchImpl))
      .resolves.toBeUndefined();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects a missing token", async () => {
    await expect(verifyTurnstile(request, env, "", vi.fn()))
      .rejects.toMatchObject({ status: 403, code: "HUMAN_CHECK_REQUIRED" });
  });

  it("rejects a provider failure", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: false })));

    await expect(verifyTurnstile(request, env, "rejected-token", fetchImpl))
      .rejects.toMatchObject({ status: 403, code: "HUMAN_CHECK_FAILED" });
  });

  it("reports a network failure as unavailable", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("network unavailable"));

    await expect(verifyTurnstile(request, env, "one-time-token", fetchImpl))
      .rejects.toMatchObject({ status: 502, code: "HUMAN_CHECK_UNAVAILABLE" });
  });

  it("submits the token once and resolves on success", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true })));

    await expect(verifyTurnstile(request, env, "one-time-token", fetchImpl)).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(options).toMatchObject({
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(options.body).toBeInstanceOf(URLSearchParams);
    expect(Object.fromEntries(options.body)).toEqual({
      secret: "server-secret",
      response: "one-time-token",
      remoteip: "203.0.113.7",
    });
  });
});
