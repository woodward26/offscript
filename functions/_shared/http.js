export function json(data, status = 200, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(data), {
    status,
    headers,
  });
}

export function apiError(code, message, status) {
  return json({ error: { code, message } }, status);
}

function requestTooLarge() {
  return Object.assign(new Error("Request too large"), {
    status: 413,
    code: "REQUEST_TOO_LARGE",
  });
}

export async function readJson(request, maxBytes = 500_000) {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && /^\d+$/.test(contentLength)) {
    if (BigInt(contentLength) > BigInt(maxBytes)) throw requestTooLarge();
  }

  const reader = request.body?.getReader();
  const chunks = [];
  let byteLength = 0;

  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        byteLength += value.byteLength;
        if (byteLength > maxBytes) {
          await reader.cancel().catch(() => {});
          throw requestTooLarge();
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(bytes);
  try { return JSON.parse(text); }
  catch { throw Object.assign(new Error("Invalid JSON"), { status: 400, code: "INVALID_JSON" }); }
}
