import { describe, expect, it, vi } from "vitest";
import { createDevAccount, createDevAuthClient, createDevFetch, isDevDiagnosticsUrl } from "./devAuthClient.js";

describe("DEV diagnostics activation", () => {
  it.each([
    ["https://offscript.test/?t=DEV", true],
    ["https://offscript.test/?x=1&t=DEV#trip", true],
    ["https://offscript.test/?t=DEVIL", false],
    ["https://offscript.test/?t=dev", false],
    ["https://offscript.test/?t=%20DEV", false],
    ["https://offscript.test/#?t=DEV", false],
    ["https://offscript.test/", false],
    ["https://offscript.test/?t=DEV&t=DEV", false],
    ["https://offscript.test/?t=DEV&t=prod", false],
    ["https://offscript.test/?t=prod&t=DEV", false],
    ["https://offscript.test/?%74=DEV", false],
    ["https://offscript.test/?t=%44EV", false],
    ["https://offscript.test/?t%3DDEV", false],
    ["https://offscript.test/?t=DEV&t%3Dprod", false],
    ["https://offscript.test/?t=DEV&%74=prod", false],
    ["https://offscript.test/?t=+DEV", false],
    ["https://offscript.test/?T=DEV", false],
    ["https://offscript.test/?t=&x=1", false],
  ])("matches only the exact DEV query value for %s", (url, expected) => {
    expect(isDevDiagnosticsUrl(url)).toBe(expected);
  });

  it("supports URL and location-like values without decoding the raw query", () => {
    expect(isDevDiagnosticsUrl(new URL("https://offscript.test/?x=1&t=DEV"))).toBe(true);
    expect(isDevDiagnosticsUrl({ href: "https://offscript.test/?t=DEV&x=1" })).toBe(true);
    expect(isDevDiagnosticsUrl({ search: "?t=DEV", href: "https://offscript.test/?t=%44EV" })).toBe(false);
  });
});

describe("DEV account boundary", () => {
  it("provides an authenticated admin session without touching global fetch", async () => {
    const globalFetch = vi.spyOn(globalThis, "fetch");
    const client = createDevAuthClient();
    const { data } = await client.auth.getSession();
    const subscription = client.auth.onAuthStateChange(vi.fn());
    expect(data.session).toMatchObject({ access_token: "dev-token", user: { id: "dev-user", email: "dev@offscript.local" } });
    expect(subscription.data.subscription.unsubscribe).toEqual(expect.any(Function));
    expect(globalFetch).not.toHaveBeenCalled();
    globalFetch.mockRestore();
  });

  it("models auth changes, unsubscribe, sign-out, and deterministic re-sign-in", async () => {
    const client = createDevAuthClient();
    const first = vi.fn();
    const removed = vi.fn();
    const firstSubscription = client.auth.onAuthStateChange(first).data.subscription;
    const removedSubscription = client.auth.onAuthStateChange(removed).data.subscription;
    removedSubscription.unsubscribe();

    expect((await client.auth.getSession()).data.session).not.toBeNull();
    await client.auth.signOut();
    expect(first).toHaveBeenLastCalledWith("SIGNED_OUT", null);
    expect(removed).not.toHaveBeenCalled();
    expect((await client.auth.getSession()).data.session).toBeNull();

    await client.auth.signInWithOtp({ email: "dev@offscript.local" });
    const restored = (await client.auth.getSession()).data.session;
    expect(restored).not.toBeNull();
    expect(first).toHaveBeenLastCalledWith("SIGNED_IN", restored);
    firstSubscription.unsubscribe();
  });

  it("builds revision and promotion dates from an injected clock", () => {
    const account = createDevAccount(Date.parse("2031-03-04T12:00:00.000Z"));
    expect(account.activeTrip.revisionDeadline).toBe("2031-03-11T12:00:00.000Z");
    expect(account.balance.promotionalExpiresAt).toBe("2031-06-02T12:00:00.000Z");
  });

  it("serves only deterministic same-origin fixtures with no-store headers", async () => {
    const globalFetch = vi.spyOn(globalThis, "fetch");
    const fetchImpl = createDevFetch({ origin: "https://offscript.test", now: Date.parse("2031-03-04T12:00:00.000Z") });
    const accountResponse = await fetchImpl("/api/account/me");
    const promoResponse = await fetchImpl("https://offscript.test/api/admin/promotions/current");
    const blockedResponse = await fetchImpl("https://api.stripe.com/v1/checkout/sessions");
    expect(accountResponse.status).toBe(200);
    expect(accountResponse.headers.get("cache-control")).toBe("no-store");
    expect((await accountResponse.json()).balance).toMatchObject({ total: 4, promotional: 3 });
    expect(await promoResponse.json()).toMatchObject({ code: "OS-DEMO-2031", usedCount: 7, limit: 25 });
    expect(blockedResponse.status).toBe(503);
    expect(blockedResponse.headers.get("cache-control")).toBe("no-store");
    expect((await blockedResponse.json()).error.code).toBe("DEV_NETWORK_BLOCKED");
    expect(globalFetch).not.toHaveBeenCalled();
    globalFetch.mockRestore();
  });

  it("honors Request methods and init precedence while allowing only intended GET routes", async () => {
    const fetchImpl = createDevFetch({ origin: "https://offscript.test" });
    const accountRequest = new Request("https://offscript.test/api/account/me", { method: "POST" });
    expect((await fetchImpl(accountRequest)).status).toBe(503);
    expect((await fetchImpl(accountRequest, { method: "GET" })).status).toBe(200);
    expect((await fetchImpl("/api/account/me", { method: "HEAD" })).status).toBe(503);
    expect((await fetchImpl("/api/admin/promotions/current", { method: "POST" })).status).toBe(503);
    expect((await fetchImpl("/api/account/unknown", { method: "GET" })).status).toBe(503);
    expect((await fetchImpl("https://other.test/api/account/me")).status).toBe(503);

    for (const response of [
      await fetchImpl("/api/account/me"),
      await fetchImpl("/not-allowed"),
    ]) expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
