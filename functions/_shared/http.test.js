import { describe, expect, it } from "vitest";
import { json, readJson } from "./http.js";

function streamingRequest(chunks, contentLength) {
  const encoder = new TextEncoder();
  const headers = new Headers();
  if (contentLength !== undefined) headers.set("content-length", contentLength);
  return {
    headers,
    body: new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    }),
  };
}

describe("json", () => {
  it("does not allow callers to override JSON or no-store headers", () => {
    const response = json({ ok: true }, 200, {
      "Content-Type": "text/html",
      "Cache-Control": "public, max-age=3600",
      "x-request-id": "request-1",
    });

    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("request-1");
  });
});

describe("readJson", () => {
  it("rejects an oversized valid Content-Length before reading the body", async () => {
    let bodyRead = false;
    const request = {
      headers: new Headers({ "content-length": "11" }),
      get body() {
        bodyRead = true;
        return null;
      },
    };

    await expect(readJson(request, 10))
      .rejects.toMatchObject({ status: 413, code: "REQUEST_TOO_LARGE" });
    expect(bodyRead).toBe(false);
  });

  it("enforces the byte cap when the declared length is untrusted", async () => {
    const request = streamingRequest(["123", "456"], "2");

    await expect(readJson(request, 5))
      .rejects.toMatchObject({ status: 413, code: "REQUEST_TOO_LARGE" });
  });

  it("enforces the byte cap when Content-Length is missing", async () => {
    const request = streamingRequest(["123", "456"]);

    await expect(readJson(request, 5))
      .rejects.toMatchObject({ status: 413, code: "REQUEST_TOO_LARGE" });
  });

  it("parses a valid streamed JSON body", async () => {
    const request = streamingRequest(['{"ok":', "true}"]);

    await expect(readJson(request, 20)).resolves.toEqual({ ok: true });
  });

  it("preserves the invalid JSON error", async () => {
    const request = streamingRequest(["not-json"]);

    await expect(readJson(request, 20))
      .rejects.toMatchObject({ status: 400, code: "INVALID_JSON" });
  });
});
