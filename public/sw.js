const CACHES = {
  shell: "offscript-shell-v3",
  assets: "offscript-assets-v3",
  trips: "offscript-trips-v3",
  alerts: "offscript-alerts-v3",
};

const KEEP = new Set(Object.values(CACHES));
const SHELL = ["/", "/index.html", "/manifest.json", "/offline.html"];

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

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const { pathname } = url;

  // AI requests, votes, and all other mutations must always reach the server.
  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  // User data is fresh-first, with the last successful version available offline.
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
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          const cache = await caches.open(CACHES.shell);
          if (response.ok) await cache.put("/index.html", response.clone());
          return response;
        })
        .catch(
          async () =>
            (await caches.match("/index.html")) || caches.match("/offline.html"),
        ),
    );
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});
