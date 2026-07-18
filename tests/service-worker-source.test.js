// @vitest-environment node
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const source = readFileSync("public/sw.js", "utf8");

function response(body, url, options = {}) {
  const value = new Response(body, {
    status: options.status || 200,
    headers: { "content-type": options.contentType || "text/html; charset=utf-8" },
  });
  Object.defineProperties(value, {
    url: { value: options.finalUrl || url },
    redirected: { value: Boolean(options.redirected) },
  });
  return value;
}

function createWorkerHarness() {
  const handlers = new Map();
  const stores = new Map();
  let fetchImpl = vi.fn();
  let rejectOpen = false;
  let rejectPut = false;
  const cacheKey = (request) => {
    const raw = typeof request === "string" ? request : request.url;
    return new URL(raw, "https://offscript.test").href.replace(/#.*$/, "");
  };
  const cacheFor = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      addAll: async () => undefined,
      match: async (request) => store.get(cacheKey(request))?.clone(),
      put: async (request, value) => {
        if (rejectPut) throw new Error("cache put failed");
        store.set(cacheKey(request), value.clone());
      },
    };
  };
  const caches = {
    open: async (name) => {
      if (rejectOpen) throw new Error("cache open failed");
      return cacheFor(name);
    },
    match: async (request) => {
      for (const store of stores.values()) {
        const match = store.get(cacheKey(request));
        if (match) return match.clone();
      }
      return undefined;
    },
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
  };
  const self = {
    location: { origin: "https://offscript.test" },
    addEventListener: (name, handler) => handlers.set(name, handler),
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  vm.runInNewContext(source, {
    self,
    caches,
    fetch: (...args) => fetchImpl(...args),
    URL,
    Response,
    AbortController,
    setTimeout,
    clearTimeout,
  });

  return {
    cacheFor,
    setFetch(implementation) {
      fetchImpl = vi.fn(implementation);
      return fetchImpl;
    },
    failCache({ open = false, put = false } = {}) {
      rejectOpen = open;
      rejectPut = put;
    },
    async navigate(path) {
      const url = new URL(path, self.location.origin).href;
      const request = { url, method: "GET", mode: "navigate", headers: new Headers() };
      let responsePromise;
      handlers.get("fetch")({ request, respondWith: (promise) => { responsePromise = promise; } });
      return responsePromise;
    },
  };
}

describe("service worker policy", () => {
  it.each([
    "offscript-shell-v4",
    "offscript-assets-v4",
    "offscript-trips-v4",
    "offscript-alerts-v4",
  ])("declares %s", (cache) => expect(source).toContain(cache));

  it.each([
    "offscript-shell-v3",
    "offscript-assets-v3",
    "offscript-trips-v3",
    "offscript-alerts-v3",
  ])("retires %s through cache migration", (cache) => {
    expect(source).not.toContain(`\"${cache}\"`);
    expect(source).toContain("!KEEP.has(key)");
    expect(source).toContain("caches.delete(key)");
  });

  it.each(["/icon-192.png", "/icon-512.png", "/apple-touch-icon.png"])(
    "pre-caches the %s shell asset",
    (asset) => expect(source).toContain(asset),
  );

  it("keeps mutations network-only", () => {
    expect(source).toContain('request.method !== "GET"');
  });

  it.each([
    "/api/account/",
    "/api/planning/",
    "/api/checkout/",
    "/api/stripe/",
    "/api/promotions/",
    "/api/admin/",
  ])("keeps %s network-only", (route) => expect(source).toContain(route));

  it("never handles authorization-bearing requests", () => {
    expect(source).toContain('request.headers.has("authorization")');
  });

  it("routes trips and alerts through network-first", () => {
    expect(source).toContain('pathname.startsWith("/api/trip/")');
    expect(source).toContain('pathname.startsWith("/api/alert/")');
    expect(source).toContain("networkFirst");
  });

  it("checks privacy guards before public API cache branches", () => {
    const methodGuard = source.indexOf('request.method !== "GET"');
    const authorizationGuard = source.indexOf('request.headers.has("authorization")');
    const privateGuard = source.indexOf("PRIVATE_API_PREFIXES.some");
    const tripBranch = source.indexOf('pathname.startsWith("/api/trip/")');
    const alertBranch = source.indexOf('pathname.startsWith("/api/alert/")');

    expect(methodGuard).toBeGreaterThan(-1);
    expect(authorizationGuard).toBeGreaterThan(methodGuard);
    expect(privateGuard).toBeGreaterThan(authorizationGuard);
    expect(tripBranch).toBeGreaterThan(privateGuard);
    expect(alertBranch).toBeGreaterThan(privateGuard);
  });

  it("does not route Stripe webhooks or private responses through cache helpers", () => {
    expect(source).not.toMatch(/networkFirst\([^\n]*stripe/i);
    expect(source).not.toMatch(/staleWhileRevalidate\([^\n]*api/i);
  });

  it("provides a navigation fallback", () => {
    expect(source).toContain('caches.match("/offline.html")');
  });
});

describe("service worker navigation behavior", () => {
  let worker;

  beforeEach(async () => {
    worker = createWorkerHarness();
    await worker.cacheFor("offscript-shell-v4").put(
      "/index.html",
      response("KNOWN SPA SHELL", "https://offscript.test/index.html"),
    );
  });

  it("does not let an online policy visit replace the offline SPA shell", async () => {
    worker.setFetch((request) => response("PRIVACY", request.url));
    expect(await (await worker.navigate("/privacy.html")).text()).toBe("PRIVACY");

    worker.setFetch(async () => { throw new Error("offline"); });
    expect(await (await worker.navigate("/")).text()).toBe("KNOWN SPA SHELL");
  });

  it.each(["privacy.html", "terms.html", "refunds.html", "acceptable-use.html"])(
    "caches %s under its own URL for offline use",
    async (file) => {
      worker.setFetch((request) => response(`POLICY:${file}`, request.url));
      await worker.navigate(`/${file}`);
      worker.setFetch(async () => { throw new Error("offline"); });

      expect(await (await worker.navigate(`/${file}`)).text()).toBe(`POLICY:${file}`);
      expect(await (await worker.navigate("/")).text()).toBe("KNOWN SPA SHELL");
    },
  );

  it("recognizes policy paths with query strings and fragments without poisoning the shell", async () => {
    worker.setFetch((request) => response("PRINT PRIVACY", request.url));
    await worker.navigate("/privacy.html?print=1#contact");
    worker.setFetch(async () => { throw new Error("offline"); });

    expect(await (await worker.navigate("/privacy.html?print=1#other")).text()).toBe("PRINT PRIVACY");
    expect(await (await worker.navigate("/")).text()).toBe("KNOWN SPA SHELL");
  });

  it.each([
    { label: "redirected", options: { redirected: true, finalUrl: "https://offscript.test/" } },
    { label: "non-HTML", options: { contentType: "application/json" } },
  ])("does not cache a $label response as a policy or shell", async ({ options }) => {
    worker.setFetch((request) => response("UNSAFE", request.url, options));
    await worker.navigate("/privacy.html");
    worker.setFetch(async () => { throw new Error("offline"); });

    expect(await (await worker.navigate("/privacy.html")).text()).toBe("KNOWN SPA SHELL");
    expect(await (await worker.navigate("/")).text()).toBe("KNOWN SPA SHELL");
  });

  it.each([
    { label: "malformed prefix", contentType: "text/html-malformed", cached: false },
    { label: "mixed-case parameters", contentType: " Text/HTML ; Charset=UTF-8", cached: true },
  ])("handles $label MIME values exactly", async ({ contentType, cached }) => {
    worker.setFetch((request) => response("MIME POLICY", request.url, { contentType }));
    await worker.navigate("/privacy.html");
    worker.setFetch(async () => { throw new Error("offline"); });
    const body = await (await worker.navigate("/privacy.html")).text();
    expect(body).toBe(cached ? "MIME POLICY" : "KNOWN SPA SHELL");
  });

  it.each(["open", "put"])("returns an online policy when cache %s fails", async (failure) => {
    worker.setFetch((request) => response("ONLINE POLICY", request.url));
    worker.failCache({ [failure]: true });
    expect(await (await worker.navigate("/privacy.html")).text()).toBe("ONLINE POLICY");
  });

  it.each(["open", "put"])("returns an online app shell when cache %s fails", async (failure) => {
    worker.setFetch((request) => response("ONLINE APP", request.url));
    worker.failCache({ [failure]: true });
    expect(await (await worker.navigate("/")).text()).toBe("ONLINE APP");
  });

  it("uses the global offline shell when the policy cache cannot be opened", async () => {
    worker.setFetch(async () => { throw new Error("offline"); });
    worker.failCache({ open: true });
    expect(await (await worker.navigate("/privacy.html")).text()).toBe("KNOWN SPA SHELL");
  });

  it("updates the shell only from a successful same-path HTML app navigation", async () => {
    worker.setFetch((request) => response("FRESH SPA SHELL", request.url));
    await worker.navigate("/");
    worker.setFetch(async () => { throw new Error("offline"); });

    expect(await (await worker.navigate("/")).text()).toBe("FRESH SPA SHELL");
  });
});
