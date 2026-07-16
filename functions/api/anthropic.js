import { requireUser } from "../_shared/auth.js";
import { apiError, json } from "../_shared/http.js";
import { authorizeJobCall } from "../_shared/planning.js";
import { createAdminClient } from "../_shared/supabase.js";

// POST /api/anthropic - temporary migration proxy while the DeepSeek adapter is built.
// Credentials and rate-limit state stay on the server.

export async function onRequestPost({ request, env }) {
  let user;
  try {
    user = await requireUser(request, env);
    const jobId = request.headers.get("x-planning-job") || "";
    if (!/^[0-9a-f-]{36}$/i.test(jobId)) {
      return apiError("JOB_REQUIRED", "Start a trip before requesting research.", 409);
    }
    if (!env?.ANTHROPIC_API_KEY || !env?.TRIPS) {
      return json({ error: { message: "OffScript is not configured yet." } }, 503);
    }
    await authorizeJobCall(createAdminClient(env), user.id, jobId);
  } catch (error) {
    if (["AUTH_REQUIRED", "AUTH_INVALID", "JOB_NOT_ACTIVE"].includes(error?.code)) {
      return apiError(error.code, error.message, error.status);
    }
    return apiError("PROVIDER_UNAVAILABLE", "Research service is temporarily unavailable.", 503);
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

  // Pin a safe response range regardless of what the browser asks for.
  body.max_tokens = Math.min(
    Math.max(Number.parseInt(body.max_tokens, 10) || 1000, 1),
    2000,
  );

  // Forty calls per address in a rolling ten-minute bucket.
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const windowKey = `rl:${ip}:${Math.floor(Date.now() / 600000)}`;

  try {
    const used = Number.parseInt((await env.TRIPS.get(windowKey)) || "0", 10);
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

  const headers = new Headers(upstream.headers);
  headers.set("content-type", "application/json");
  headers.set("cache-control", "no-store");
  headers.delete("set-cookie");
  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}
