# OffScript Package Regeneration and Safety Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Promote the attached v30 application into the deployable package, repair critical API and offline defects, connect weekly trip alerts, and turn the DEV fixture into a deterministic green/red self-test.

**Architecture:** The attached v30 source becomes the canonical React baseline. Small alert and diagnostics modules are introduced around it without attempting the full workspace redesign in the same change. Cloudflare Functions remain the backend, and the classic service worker gains explicit versioned caching strategies.

**Tech Stack:** React 18, Vite 5, Vitest, Testing Library, Cloudflare Pages Functions/KV, browser Cache API, service workers.

## Global Constraints

- Preserve every input and user-facing feature in the attached v30 artifact.
- Preserve backward compatibility with existing v20 and v30 shared-trip payloads through safe defaults.
- Entering trip code `DEV` must make no external API calls.
- Network mutations, AI calls, vote writes, and claim writes must never be cached.
- Missing, expired, or malformed alerts must not block the itinerary.
- Reduced-motion and keyboard focus behavior from v30 must remain intact.
- DeepSeek is the final generative planning provider; `deepseek-v4-flash` is the default and `deepseek-v4-pro` is escalation-only.
- No provider API key may appear in browser code or client-visible configuration.
- The workspace is not currently a Git repository; run each commit command only after Git has been initialized by the user.

## Delivery Sequence

This is Plan 1 of 5:

1. Package regeneration and safety foundation — this plan.
2. DeepSeek planning gateway and live-data retrieval separation.
3. Guided builder and Quick Plan.
4. Adaptive itinerary: Live Day Reflow, Smart Plan B, and Recommendation Confidence.
5. Trip Ready center and workspace polish.

---

## File Structure

- `src/App.jsx` — canonical v30 app and integration points for alerts and DEV diagnostics.
- `src/features/alerts/alertService.js` — alert fetching, normalization, and dismissal keys.
- `src/features/alerts/TripAlertBanner.jsx` — visible alert UI and stop/day actions.
- `src/features/alerts/alertService.test.js` — alert response and error contracts.
- `src/features/alerts/TripAlertBanner.test.jsx` — accessible rendering and actions.
- `src/dev/devAssertions.js` — deterministic DOM assertion definitions and runner.
- `src/dev/DevDiagnostics.jsx` — DEV-only green/red report.
- `src/dev/devAssertions.test.js` — assertion runner tests.
- `src/test/setup.js` — DOM test setup.
- `functions/api/anthropic.js` — fixed Turnstile handling and normalized proxy errors.
- `functions/api/anthropic.test.js` — Cloudflare handler tests using mocked bindings and fetch.
- `public/sw.js` — versioned app-shell, asset, trip, and alert caching.
- `public/offline.html` — navigation fallback when the application shell has never been cached.
- `tests/service-worker-source.test.js` — cache-policy contract checks.
- `package.json` — test scripts and dependencies.
- `vite.config.js` — Vitest configuration.

### Task 1: Establish the Test and Build Safety Net

**Files:**
- Modify: `package.json`
- Modify: `vite.config.js`
- Create: `src/test/setup.js`

**Interfaces:**
- Produces: `npm test`, `npm run test:watch`, and a jsdom environment with jest-dom matchers.

- [ ] **Step 1: Add the test scripts and dependencies**

Replace `package.json` with:

```json
{
  "name": "offscript",
  "private": true,
  "version": "2.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "check": "npm test && npm run build",
    "preview": "wrangler pages dev dist",
    "deploy": "npm run check && wrangler pages deploy dist"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "^6.6.3",
    "@testing-library/react": "^16.1.0",
    "@vitejs/plugin-react": "^4.3.4",
    "jsdom": "^25.0.1",
    "vite": "^5.4.11",
    "vitest": "^2.1.8",
    "wrangler": "^3.99.0"
  }
}
```

- [ ] **Step 2: Configure Vitest**

Replace `vite.config.js` with:

```js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.js"],
    restoreMocks: true,
    clearMocks: true,
  },
});
```

Create `src/test/setup.js`:

```js
import "@testing-library/jest-dom/vitest";
```

- [ ] **Step 3: Install and run the empty suite**

Run: `npm install`

Run: `npm test -- --passWithNoTests`

Expected: exit code 0 and `No test files found` or an empty passing suite.

- [ ] **Step 4: Verify the unchanged application still builds**

Run: `npm run build`

Expected: Vite writes `dist/` with no compilation error.

- [ ] **Step 5: Commit after Git is available**

```powershell
git add package.json package-lock.json vite.config.js src/test/setup.js
git commit -m "test: establish frontend safety net"
```

### Task 2: Regenerate the Deployable Package from v30

**Files:**
- Replace: `src/App.jsx`
- Reference source: `C:\Users\Omair\.codex\attachments\c3eeccc8-4d1c-4928-b96a-11cec5436338\pasted-text.txt`

**Interfaces:**
- Produces: the v30 `OffScript` default export, `DEV` trip-code fixture, compare bar, phrasebook, live mode, stop alternatives, claims, spend logging, rainproofing, day images, taste memory, and recent-trip history.

- [ ] **Step 1: Record the failing package-regeneration contract**

Create `src/App.package.test.js`:

```js
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const appSource = readFileSync(new URL("./App.jsx", import.meta.url), "utf8");

describe("deployable v30 package", () => {
  it.each([
    "function devMockTrip()",
    "function compareSwap(i)",
    "function rainproofDay(i)",
    "function loadFromHistory(id)",
    "Say it like a local",
    "Live mode",
  ])("contains %s", (contract) => {
    expect(appSource).toContain(contract);
  });

  it("does not call a model vendor directly from the browser", () => {
    expect(appSource).not.toContain("https://api.anthropic.com");
    expect(appSource).not.toContain("https://api.deepseek.com");
  });
});
```

- [ ] **Step 2: Verify the old v20 package fails the contract**

Run: `npm test -- src/App.package.test.js`

Expected: failures for the v30-only contracts.

- [ ] **Step 3: Replace App.jsx using the attached source exactly**

Use `apply_patch` to replace `src/App.jsx` with the complete UTF-8 contents of:

```text
C:\Users\Omair\.codex\attachments\c3eeccc8-4d1c-4928-b96a-11cec5436338\pasted-text.txt
```

Do not copy the attachment's display label or Markdown fencing; the first source line must be:

```jsx
import { useState, useEffect } from "react";
```

The final source line must close the `OffScript` component:

```jsx
}
```

- [ ] **Step 4: Route artifact model calls through the server proxy**

Replace both direct vendor fetches in `src/App.jsx`:

```js
const res = await fetch("/api/anthropic", {
  method: "POST",
  headers: apiHeaders(),
  body: JSON.stringify(body),
});
```

The temporary `/api/anthropic` route remains a server-side migration seam during Plan 1. Plan 2 replaces this client contract with `/api/ai`, DeepSeek planning, and a separate live-data retrieval adapter.

- [ ] **Step 5: Verify package contracts and build**

Run: `npm test -- src/App.package.test.js`

Expected: 7 passing contract cases.

Run: `npm run build`

Expected: Vite compiles the full v30 app successfully.

- [ ] **Step 6: Commit after Git is available**

```powershell
git add src/App.jsx src/App.package.test.js
git commit -m "feat: regenerate deployable app from v30"
```

### Task 3: Repair and Harden the Temporary Research Proxy

**Files:**
- Create: `functions/api/anthropic.test.js`
- Modify: `functions/api/anthropic.js`

**Interfaces:**
- Consumes: `{ request, env }` from Cloudflare Pages.
- Produces: `onRequestPost({ request, env }): Promise<Response>` with Turnstile, rate limiting, validation, and normalized upstream errors.
- This route is temporary migration infrastructure; Plan 2 moves generative planning to DeepSeek and confines live-data retrieval behind a separate adapter.

- [ ] **Step 1: Write failing handler tests**

Create `functions/api/anthropic.test.js`:

```js
import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequestPost } from "./anthropic.js";

const request = (body = { messages: [{ role: "user", content: "hello" }] }, headers = {}) =>
  new Request("https://offscript.test/api/anthropic", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const env = (overrides = {}) => ({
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
      request: request(undefined, { "x-turnstile-token": "human" }),
      env: env({ TURNSTILE_SECRET: "secret" }),
    });

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 503 when the API key or KV binding is missing", async () => {
    const response = await onRequestPost({ request: request(), env: {} });
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: { message: "OffScript is not configured yet." },
    });
  });

  it("rejects empty messages", async () => {
    const response = await onRequestPost({ request: request({ messages: [] }), env: env() });
    expect(response.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run the tests and confirm the undefined-context defect**

Run: `npm test -- functions/api/anthropic.test.js`

Expected: the Turnstile case fails with `context is not defined`; configuration behavior also fails.

- [ ] **Step 3: Replace the handler with a complete safe implementation**

Replace `functions/api/anthropic.js` with:

```js
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

export async function onRequestPost({ request, env }) {
  if (!env?.ANTHROPIC_API_KEY || !env?.TRIPS) {
    return json({ error: { message: "OffScript is not configured yet." } }, 503);
  }

  if (env.TURNSTILE_SECRET) {
    try {
      const token = request.headers.get("x-turnstile-token") || "";
      const ip = request.headers.get("cf-connecting-ip") || "";
      const vr = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
      });
      const verification = await vr.json();
      if (!verification.success) {
        return json({ error: { message: "Human check failed — reload the page and try again." } }, 403);
      }
    } catch {
      return json({ error: { message: "Human verification is temporarily unavailable." } }, 502);
    }
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: { message: "Bad request" } }, 400);
  }
  if (!Array.isArray(body.messages) || !body.messages.length) {
    return json({ error: { message: "No messages" } }, 400);
  }
  body.max_tokens = Math.min(Math.max(Number.parseInt(body.max_tokens, 10) || 1000, 1), 2000);

  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const windowKey = `rl:${ip}:${Math.floor(Date.now() / 600000)}`;
  let used;
  try {
    used = Number.parseInt((await env.TRIPS.get(windowKey)) || "0", 10);
    if (used >= 40) {
      return json({ error: { message: "You're planning fast! Give it a few minutes and try again." } }, 429);
    }
    await env.TRIPS.put(windowKey, String(used + 1), { expirationTtl: 700 });
  } catch {
    return json({ error: { message: "Rate limiting is temporarily unavailable." } }, 503);
  }

  let upstream;
  try {
    upstream = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
    });
  } catch {
    return json({ error: { message: "Research service is temporarily unavailable." } }, 502);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "Content-Type": "application/json" },
  });
}
```

- [ ] **Step 4: Verify handler and full test suites**

Run: `npm test -- functions/api/anthropic.test.js`

Expected: all 3 tests pass.

Run: `npm test`

Expected: all current tests pass.

- [ ] **Step 5: Commit after Git is available**

```powershell
git add functions/api/anthropic.js functions/api/anthropic.test.js
git commit -m "fix: harden anthropic proxy configuration"
```

### Task 4: Connect Weekly Change Alerts to the App

**Files:**
- Create: `src/features/alerts/alertService.js`
- Create: `src/features/alerts/alertService.test.js`
- Create: `src/features/alerts/TripAlertBanner.jsx`
- Create: `src/features/alerts/TripAlertBanner.test.jsx`
- Modify: `src/App.jsx`

**Interfaces:**
- Produces: `loadTripAlert(code, fetchImpl): Promise<TripAlert|null>`.
- Produces: `alertDismissalKey(code, at): string`.
- Produces: `<TripAlertBanner alert onDismiss onViewStop onRefreshDay />`.
- `TripAlert` shape: `{ at: number, changed: Array<{ name: string, note: string }> }`.

- [ ] **Step 1: Write the alert service tests**

Create `src/features/alerts/alertService.test.js`:

```js
import { describe, expect, it, vi } from "vitest";
import { alertDismissalKey, loadTripAlert } from "./alertService.js";

describe("alert service", () => {
  it("normalizes a valid alert", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      at: 123,
      changed: [{ name: "Club Test", note: "Lineup moved" }],
    })));
    await expect(loadTripAlert("ABC234", fetchImpl)).resolves.toEqual({
      at: 123,
      changed: [{ name: "Club Test", note: "Lineup moved" }],
    });
  });

  it.each([null, {}, { at: "now", changed: [] }, { at: 1, changed: [{ note: "missing name" }] }])(
    "returns null for malformed payload %j",
    async (payload) => {
      const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload)));
      await expect(loadTripAlert("ABC234", fetchImpl)).resolves.toBeNull();
    },
  );

  it("returns null when the network fails", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(loadTripAlert("ABC234", fetchImpl)).resolves.toBeNull();
  });

  it("keys dismissal by trip and alert timestamp", () => {
    expect(alertDismissalKey("abc234", 123)).toBe("offscript:alert-dismissed:ABC234:123");
  });
});
```

- [ ] **Step 2: Run the service tests and verify they fail**

Run: `npm test -- src/features/alerts/alertService.test.js`

Expected: module-not-found failure for `alertService.js`.

- [ ] **Step 3: Implement the alert service**

Create `src/features/alerts/alertService.js`:

```js
const cleanCode = (code) => String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);

export const alertDismissalKey = (code, at) =>
  `offscript:alert-dismissed:${cleanCode(code)}:${Number(at)}`;

export async function loadTripAlert(code, fetchImpl = fetch) {
  const safeCode = cleanCode(code);
  if (!safeCode) return null;
  try {
    const response = await fetchImpl(`/api/alert/${safeCode}`);
    if (!response.ok) return null;
    const value = await response.json();
    if (!value || !Number.isFinite(value.at) || !Array.isArray(value.changed) || !value.changed.length) return null;
    const changed = value.changed
      .filter((item) => item && typeof item.name === "string" && item.name.trim() && typeof item.note === "string")
      .map((item) => ({ name: item.name.trim(), note: item.note.trim() }));
    return changed.length ? { at: value.at, changed } : null;
  } catch {
    return null;
  }
}
```

- [ ] **Step 4: Write and implement the banner component test-first**

Create `src/features/alerts/TripAlertBanner.test.jsx`:

```jsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TripAlertBanner } from "./TripAlertBanner.jsx";

const alert = { at: 123, changed: [{ name: "Club Test", note: "Lineup moved" }] };

it("shows the change and exposes recovery actions", () => {
  const onViewStop = vi.fn();
  const onRefreshDay = vi.fn();
  const onDismiss = vi.fn();
  render(<TripAlertBanner alert={alert} onViewStop={onViewStop} onRefreshDay={onRefreshDay} onDismiss={onDismiss} />);

  expect(screen.getByTestId("trip-alert-banner")).toHaveTextContent("Club Test");
  fireEvent.click(screen.getByRole("button", { name: "View affected stop" }));
  fireEvent.click(screen.getByRole("button", { name: "Refresh affected day" }));
  fireEvent.click(screen.getByRole("button", { name: "Dismiss trip alert" }));
  expect(onViewStop).toHaveBeenCalledWith("Club Test");
  expect(onRefreshDay).toHaveBeenCalledWith("Club Test");
  expect(onDismiss).toHaveBeenCalledTimes(1);
});
```

Create `src/features/alerts/TripAlertBanner.jsx`:

```jsx
export function TripAlertBanner({ alert, onDismiss, onViewStop, onRefreshDay }) {
  if (!alert?.changed?.length) return null;
  const first = alert.changed[0];
  const extra = alert.changed.length - 1;
  return (
    <section className="trip-alert" data-testid="trip-alert-banner" aria-labelledby="trip-alert-title">
      <div>
        <strong id="trip-alert-title">Trip update: {first.name}</strong>
        <p>{first.note}{extra > 0 ? ` · ${extra} more change${extra === 1 ? "" : "s"}` : ""}</p>
      </div>
      <div className="trip-alert__actions">
        <button type="button" onClick={() => onViewStop(first.name)}>View affected stop</button>
        <button type="button" onClick={() => onRefreshDay(first.name)}>Refresh affected day</button>
        <button type="button" aria-label="Dismiss trip alert" onClick={onDismiss}>×</button>
      </div>
    </section>
  );
}
```

- [ ] **Step 5: Integrate alert state into App.jsx**

Add imports after the React import:

```jsx
import { TripAlertBanner } from "./features/alerts/TripAlertBanner.jsx";
import { alertDismissalKey, loadTripAlert } from "./features/alerts/alertService.js";
```

Add state beside the other top-level trip state:

```jsx
const [tripAlert, setTripAlert] = useState(null);
```

After a shared trip code becomes active, load the alert:

```jsx
useEffect(() => {
  let cancelled = false;
  if (!activeCode || activeCode === "DEV") {
    setTripAlert(activeCode === "DEV" ? {
      at: 1,
      changed: [{ name: "Mock Night Market", note: "Mock hours changed" }],
    } : null);
    return () => { cancelled = true; };
  }
  loadTripAlert(activeCode).then((value) => {
    if (cancelled || !value) return;
    const dismissed = localStorage.getItem(alertDismissalKey(activeCode, value.at)) === "1";
    setTripAlert(dismissed ? null : value);
  });
  return () => { cancelled = true; };
}, [activeCode]);
```

Render the banner before `TravelEssentials` and implement exact callbacks:

```jsx
<TripAlertBanner
  alert={tripAlert}
  onDismiss={() => {
    if (tripAlert) localStorage.setItem(alertDismissalKey(activeCode, tripAlert.at), "1");
    setTripAlert(null);
  }}
  onViewStop={(name) => {
    const node = [...document.querySelectorAll("[data-stop-name]")]
      .find((element) => element.getAttribute("data-stop-name") === name);
    node?.scrollIntoView({ behavior: "smooth", block: "center" });
  }}
  onRefreshDay={(name) => {
    const dayIndex = days.findIndex((day) => day.stops?.some((stop) => stop.name === name));
    if (dayIndex >= 0) refreshDay(dayIndex);
  }}
/>
```

Add `data-stop-name={stop.name}` to the Stop component's outer `.stop-card` element.

- [ ] **Step 6: Run focused and full checks**

Run: `npm test -- src/features/alerts`

Expected: all alert tests pass.

Run: `npm run check`

Expected: all tests pass and Vite builds.

- [ ] **Step 7: Commit after Git is available**

```powershell
git add src/App.jsx src/features/alerts
git commit -m "feat: surface weekly trip change alerts"
```

### Task 5: Upgrade Offline Caching

**Files:**
- Create: `public/offline.html`
- Modify: `public/sw.js`
- Create: `tests/service-worker-source.test.js`

**Interfaces:**
- Produces cache names `offscript-shell-v3`, `offscript-assets-v3`, `offscript-trips-v3`, and `offscript-alerts-v3`.
- Produces network-only behavior for `/api/anthropic`, `/api/ai`, `/api/votes/`, and non-GET requests.

- [ ] **Step 1: Write cache-policy contract tests**

Create `tests/service-worker-source.test.js`:

```js
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

describe("service worker policy", () => {
  it.each(["offscript-shell-v3", "offscript-assets-v3", "offscript-trips-v3", "offscript-alerts-v3"])(
    "declares %s",
    (cache) => expect(source).toContain(cache),
  );
  it("keeps mutations network-only", () => expect(source).toContain('request.method !== "GET"'));
  it("routes trips and alerts through network-first", () => {
    expect(source).toContain('pathname.startsWith("/api/trip/")');
    expect(source).toContain('pathname.startsWith("/api/alert/")');
    expect(source).toContain("networkFirst");
  });
  it("provides navigation fallback", () => expect(source).toContain('caches.match("/offline.html")'));
});
```

- [ ] **Step 2: Run and verify the old service worker fails**

Run: `npm test -- tests/service-worker-source.test.js`

Expected: failures for v3 cache names, alert policy, and offline fallback.

- [ ] **Step 3: Implement the richer service worker**

Replace `public/sw.js` with:

```js
const CACHES = {
  shell: "offscript-shell-v3",
  assets: "offscript-assets-v3",
  trips: "offscript-trips-v3",
  alerts: "offscript-alerts-v3",
};
const KEEP = new Set(Object.values(CACHES));
const SHELL = ["/", "/index.html", "/manifest.json", "/offline.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHES.shell).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => !KEEP.has(key)).map((key) => caches.delete(key))))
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
    return (await cache.match(request)) || new Response(JSON.stringify({ error: "offline" }), {
      status: 503,
      headers: { "content-type": "application/json" },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHES.assets);
  const cached = await cache.match(request);
  const update = fetch(request).then(async (response) => {
    if (response.ok) await cache.put(request, response.clone());
    return response;
  }).catch(() => cached);
  return cached || update;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const { pathname } = url;
  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  if (pathname.startsWith("/api/trip/")) {
    event.respondWith(networkFirst(request, CACHES.trips));
    return;
  }
  if (pathname.startsWith("/api/alert/")) {
    event.respondWith(networkFirst(request, CACHES.alerts, 2500));
    return;
  }
  if (pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          const cache = await caches.open(CACHES.shell);
          if (response.ok) await cache.put("/index.html", response.clone());
          return response;
        })
        .catch(async () => (await caches.match("/index.html")) || caches.match("/offline.html")),
    );
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});
```

Create `public/offline.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="theme-color" content="#120E1E" />
    <title>OffScript is offline</title>
    <style>
      body{margin:0;min-height:100vh;display:grid;place-items:center;background:#120E1E;color:#F2EDFF;font:16px system-ui,sans-serif}
      main{max-width:34rem;padding:2rem;text-align:center}h1{margin:0 0 .75rem}p{color:#A79DC9;line-height:1.6}button{padding:.8rem 1rem;border:0;border-radius:.75rem;background:linear-gradient(120deg,#FF6B4A,#8B6CFF);color:white;font-weight:700}
    </style>
  </head>
  <body><main><h1>You’re offline</h1><p>Previously opened trips remain available. Reconnect to build, refresh, vote, or share a new trip.</p><button onclick="location.reload()">Try again</button></main></body>
</html>
```

- [ ] **Step 4: Run cache contracts and build**

Run: `npm test -- tests/service-worker-source.test.js`

Expected: all service-worker contracts pass.

Run: `npm run build`

Expected: `dist/sw.js` and `dist/offline.html` exist.

- [ ] **Step 5: Commit after Git is available**

```powershell
git add public/sw.js public/offline.html tests/service-worker-source.test.js
git commit -m "feat: add resilient offline caching strategies"
```

### Task 6: Add the DEV Green/Red Assertion Pass

**Files:**
- Create: `src/dev/devAssertions.js`
- Create: `src/dev/devAssertions.test.js`
- Create: `src/dev/DevDiagnostics.jsx`
- Modify: `src/App.jsx`

**Interfaces:**
- Produces: `DEV_ASSERTIONS: Array<{ id: string, label: string, test(root): boolean }>`.
- Produces: `runDevAssertions(root): Array<{ id: string, label: string, passed: boolean }>`.
- Produces: `<DevDiagnostics active />` with Run again and Copy report actions.

- [ ] **Step 1: Write assertion-runner tests**

Create `src/dev/devAssertions.test.js`:

```js
import { describe, expect, it } from "vitest";
import { runDevAssertions } from "./devAssertions.js";

const fixture = (includeAlert = true) => {
  document.body.innerHTML = `
    <main data-testid="offscript-app">
      <section data-testid="itinerary-workspace">
        <article data-testid="itinerary-stop"></article>
        <article data-testid="itinerary-stop"></article>
        <div data-testid="compare-bar"></div>
        <div data-testid="phrasebook"></div>
        ${includeAlert ? '<div data-testid="trip-alert-banner"></div>' : ""}
        <button data-testid="vote-control">Vote</button>
      </section>
    </main>`;
  return document;
};

describe("DEV assertions", () => {
  it("passes every contract for the complete fixture", () => {
    expect(runDevAssertions(fixture()).every((result) => result.passed)).toBe(true);
  });

  it("reports a missing alert banner", () => {
    const result = runDevAssertions(fixture(false)).find((item) => item.id === "alert-banner");
    expect(result).toMatchObject({ passed: false, label: "Alert banner mounted" });
  });
});
```

- [ ] **Step 2: Verify the missing module failure**

Run: `npm test -- src/dev/devAssertions.test.js`

Expected: module-not-found failure for `devAssertions.js`.

- [ ] **Step 3: Implement deterministic assertions**

Create `src/dev/devAssertions.js`:

```js
export const DEV_ASSERTIONS = [
  { id: "app", label: "Application mounted", test: (root) => !!root.querySelector('[data-testid="offscript-app"]') },
  { id: "workspace", label: "Itinerary workspace mounted", test: (root) => !!root.querySelector('[data-testid="itinerary-workspace"]') },
  { id: "stops", label: "Expected mock stops rendered", test: (root) => root.querySelectorAll('[data-testid="itinerary-stop"]').length >= 2 },
  { id: "compare-bar", label: "Compare bar mounted", test: (root) => !!root.querySelector('[data-testid="compare-bar"]') },
  { id: "phrasebook", label: "Phrasebook mounted", test: (root) => !!root.querySelector('[data-testid="phrasebook"]') },
  { id: "alert-banner", label: "Alert banner mounted", test: (root) => !!root.querySelector('[data-testid="trip-alert-banner"]') },
  { id: "voting", label: "Voting controls mounted", test: (root) => !!root.querySelector('[data-testid="vote-control"]') },
];

export function runDevAssertions(root = document) {
  return DEV_ASSERTIONS.map(({ id, label, test }) => {
    try {
      return { id, label, passed: Boolean(test(root)) };
    } catch {
      return { id, label, passed: false };
    }
  });
}
```

- [ ] **Step 4: Implement the diagnostics panel**

Create `src/dev/DevDiagnostics.jsx`:

```jsx
import { useEffect, useMemo, useState } from "react";
import { runDevAssertions } from "./devAssertions.js";

export function DevDiagnostics({ active }) {
  const [run, setRun] = useState(0);
  const [results, setResults] = useState([]);
  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => setResults(runDevAssertions(document)));
    return () => cancelAnimationFrame(frame);
  }, [active, run]);
  const passed = useMemo(() => results.length > 0 && results.every((result) => result.passed), [results]);
  if (!active) return null;
  const report = results.map((result) => `${result.passed ? "PASS" : "FAIL"} ${result.label}`).join("\n");
  return (
    <aside className={`dev-diagnostics ${passed ? "is-pass" : "is-fail"}`} data-testid="dev-diagnostics" aria-live="polite">
      <strong>{results.length ? (passed ? "DEV checks passed" : "DEV checks failed") : "Running DEV checks"}</strong>
      <ul>{results.map((result) => <li key={result.id}>{result.passed ? "✓" : "×"} {result.label}</li>)}</ul>
      <div>
        <button type="button" onClick={() => setRun((value) => value + 1)}>Run again</button>
        <button type="button" onClick={() => navigator.clipboard?.writeText(report)}>Copy report</button>
      </div>
    </aside>
  );
}
```

- [ ] **Step 5: Add stable contracts and integrate the panel**

In `src/App.jsx`:

```jsx
import { DevDiagnostics } from "./dev/DevDiagnostics.jsx";
```

Add `data-testid="offscript-app"` to the outermost application element, `data-testid="itinerary-workspace"` to the results wrapper, `data-testid="itinerary-stop"` to each stop card, `data-testid="compare-bar"` to the previous-version bar, `data-testid="phrasebook"` to the phrasebook wrapper, and `data-testid="vote-control"` to the stop vote button.

Render the diagnostics once near the end of the outer application element:

```jsx
<DevDiagnostics active={activeCode === "DEV"} />
```

- [ ] **Step 6: Verify the one-tap green result**

Run: `npm test -- src/dev/devAssertions.test.js`

Expected: both assertion-runner tests pass.

Run: `npm run check`

Expected: all tests pass and the production build succeeds.

Start the app, enter `DEV`, and verify the panel says `DEV checks passed` with green status and individual checkmarks.

- [ ] **Step 7: Commit after Git is available**

```powershell
git add src/App.jsx src/dev
git commit -m "test: add self-verifying DEV itinerary"
```

### Task 7: Final Integration Verification

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: all Plan 1 deliverables.
- Produces: verified build and operator documentation for alerts, caching, and DEV diagnostics.

- [ ] **Step 1: Document the regenerated package and diagnostics**

Add this section to `README.md`:

```markdown
## Package baseline and DEV diagnostics

The deployable frontend now uses the v30 application baseline. It includes compare mode, phrasebook, live mode, stop swaps and undo, rainproofing, claims, spend logging, day images, taste memory, and recent-trip history.

To run the deterministic smoke test, open the app and enter trip code `DEV`. No external API calls are made. The diagnostics panel verifies the itinerary, stop cards, compare bar, phrasebook, alert banner, and voting controls, and provides a copyable green/red report.

Weekly change alerts are displayed for shared trips when the cron worker has written `alert:CODE`. Shared trips and alerts use network-first caching; the application shell and static assets remain available offline.
```

- [ ] **Step 2: Run the complete automated verification**

Run: `npm run check`

Expected: all Vitest files pass and Vite creates a production build.

- [ ] **Step 3: Run the browser smoke test**

Run: `npm run dev`

Verify at desktop width:

1. The form renders with the v30 badge and all artifact choices.
2. Code `DEV` loads without any `/api/anthropic` or `/api/ai` request.
3. Alert banner, compare bar, phrasebook, and vote controls render.
4. DEV diagnostics report green.
5. Run again preserves green results.

Verify at a 390 × 844 mobile viewport:

1. No horizontal page overflow.
2. Buttons remain keyboard/touch accessible.
3. Stop content, alert actions, and diagnostics remain readable.

- [ ] **Step 4: Verify the service worker through the production preview**

Run: `npm run build`

Run: `npm run preview`

Verify:

1. Reload once online to install the worker.
2. Open a shared trip.
3. Switch the browser offline and reload.
4. The app shell and previously loaded trip still open.
5. Building, voting, and refreshing explain that a network connection is required.

- [ ] **Step 5: Commit after Git is available**

```powershell
git add README.md
git commit -m "docs: explain v30 package and DEV checks"
```
