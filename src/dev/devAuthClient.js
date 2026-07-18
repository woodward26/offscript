const DAY = 86_400_000;

function isoAfter(now, days) {
  return new Date(now + (days * DAY)).toISOString();
}

export function isDevDiagnosticsUrl(value) {
  try {
    const href = typeof value === "string" ? value : value?.href;
    if (typeof href !== "string") return false;
    const queryStart = href.indexOf("?");
    const firstHash = href.indexOf("#");
    if (queryStart < 0 || (firstHash >= 0 && firstHash < queryStart)) return false;
    const hashStart = firstHash;
    const rawQuery = href.slice(queryStart + 1, hashStart < 0 ? href.length : hashStart);
    let literalDevPairs = 0;
    for (const pair of rawQuery.split("&")) {
      if (pair === "t=DEV") {
        literalDevPairs += 1;
        continue;
      }
      const rawKey = pair.split("=", 1)[0];
      let decodedKey;
      let decodedPair;
      try {
        decodedKey = decodeURIComponent(rawKey.replaceAll("+", " "));
        decodedPair = decodeURIComponent(pair.replaceAll("+", " "));
      }
      catch { return false; }
      if (decodedKey === "t" || decodedPair.startsWith("t=")) return false;
    }
    return literalDevPairs === 1;
  } catch {
    return false;
  }
}

export function createDevAccount(now = Date.now()) {
  return {
    user: { id: "dev-user", email: "dev@offscript.local", isAdmin: true },
    balance: {
      total: 4,
      free: 1,
      paid: 0,
      promotional: 3,
      promotionalExpiresAt: isoAfter(now, 90),
    },
    activeTrip: {
      id: "dev-trip",
      revisionsRemaining: 2,
      revisionDeadline: isoAfter(now, 7),
    },
  };
}

export const DEV_ACCOUNT = createDevAccount();

export function createDevAuthClient() {
  const initialSession = {
    access_token: "dev-token",
    user: { id: "dev-user", email: "dev@offscript.local" },
  };
  let session = initialSession;
  const listeners = new Set();
  const emit = (event) => {
    for (const listener of [...listeners]) listener(event, session);
  };
  return {
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (listener) => {
        listeners.add(listener);
        return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
      },
      signInWithOtp: async () => {
        session = initialSession;
        emit("SIGNED_IN");
        return { error: null };
      },
      signOut: async () => {
        session = null;
        emit("SIGNED_OUT");
        return { error: null };
      },
    },
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function promotionFixture(now) {
  const date = new Date(now);
  return {
    code: `OS-DEMO-${date.getUTCFullYear()}`,
    active: true,
    usedCount: 7,
    limit: 25,
    weekKey: date.toISOString().slice(0, 10),
    codeExpiresAt: isoAfter(now, 7),
  };
}

export function createDevFetch({ origin = globalThis.location?.origin || "http://localhost", now = Date.now() } = {}) {
  const account = createDevAccount(now);
  const allowedOrigin = new URL(origin).origin;
  return async function devFetch(input, init = undefined) {
    let url;
    try { url = new URL(typeof input === "string" || input instanceof URL ? input : input?.url, allowedOrigin); }
    catch { return jsonResponse({ error: { code: "DEV_NETWORK_BLOCKED", message: "DEV mode blocks unknown requests." } }, 503); }
    const method = String(init?.method ?? input?.method ?? "GET").toUpperCase();

    if (method === "GET" && url.origin === allowedOrigin && url.pathname === "/api/account/me") return jsonResponse(account);
    if (method === "GET" && url.origin === allowedOrigin && url.pathname === "/api/admin/promotions/current") return jsonResponse(promotionFixture(now));
    return jsonResponse({
      error: { code: "DEV_NETWORK_BLOCKED", message: "DEV mode blocks external and mutating service calls." },
    }, 503);
  };
}
