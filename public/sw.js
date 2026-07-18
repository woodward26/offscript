const CACHES = {
  shell: "offscript-shell-v4",
  assets: "offscript-assets-v4",
  trips: "offscript-trips-v4",
  alerts: "offscript-alerts-v4",
};

const KEEP = new Set(Object.values(CACHES));
const SHELL = [
  "/",
  "/index.html",
  "/manifest.json",
  "/offline.html",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
];
const PRIVATE_API_PREFIXES = [
  "/api/account/",
  "/api/planning/",
  "/api/checkout/",
  "/api/stripe/",
  "/api/promotions/",
  "/api/admin/",
];
const POLICY_PATHS = new Set([
  "/privacy.html",
  "/terms.html",
  "/refunds.html",
  "/acceptable-use.html",
]);
const APP_SHELL_PATHS = new Set(["/", "/index.html"]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHES.shell)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => !KEEP.has(key)).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, cacheName, timeoutMs = 5000) {
  const cache = await caches.open(cacheName);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(request, { signal: controller.signal });
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    return (
      (await cache.match(request)) ||
      new Response(JSON.stringify({ error: "offline" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      })
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHES.assets);
  const cached = await cache.match(request);
  const update = fetch(request)
    .then(async (response) => {
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);

  return cached || update;
}

function isCacheableHtml(response, expectedPaths) {
  if (!response.ok || response.redirected) return false;
  const mediaType = response.headers.get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    ?.toLowerCase();
  if (mediaType !== "text/html") return false;
  try {
    const finalUrl = new URL(response.url);
    return finalUrl.origin === self.location.origin && expectedPaths.has(finalUrl.pathname);
  } catch {
    return false;
  }
}

async function navigationFallback() {
  return (await caches.match("/index.html")) || caches.match("/offline.html");
}

async function policyNavigation(request) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    try {
      const cache = await caches.open(CACHES.shell);
      return (await cache.match(request)) || navigationFallback();
    } catch {
      return navigationFallback();
    }
  }

  if (isCacheableHtml(response, POLICY_PATHS)) {
    try {
      const cache = await caches.open(CACHES.shell);
      await cache.put(request, response.clone());
    } catch {
      // Cache failures should not prevent successful network responses.
    }
  }
  return response;
}

async function appNavigation(request, pathname) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    return navigationFallback();
  }

  if (APP_SHELL_PATHS.has(pathname) && isCacheableHtml(response, APP_SHELL_PATHS)) {
    try {
      const cache = await caches.open(CACHES.shell);
      await cache.put("/index.html", response.clone());
    } catch {
      // Cache failures should not prevent successful network responses.
    }
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const { pathname } = url;

  // AI requests, votes, and all other mutations must always reach the server.
  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (request.headers.has("authorization")) return;
  if (PRIVATE_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return;

  // Public share data is fresh-first, with the last successful version available offline.
  if (pathname.startsWith("/api/trip/")) {
    event.respondWith(networkFirst(request, CACHES.trips));
    return;
  }

  if (pathname.startsWith("/api/alert/")) {
    event.respondWith(networkFirst(request, CACHES.alerts, 2500));
    return;
  }

  // Every other API route remains network-only.
  if (pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(POLICY_PATHS.has(pathname)
      ? policyNavigation(request)
      : appNavigation(request, pathname));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});
