// POST /api/anthropic - temporary migration proxy while the DeepSeek adapter is built.
// Credentials and rate-limit state stay on the server.
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export async function onRequestPost({ request, env }) {
  if (!env?.ANTHROPIC_API_KEY || !env?.TRIPS) {
    return json({ error: { message: "OffScript is not configured yet." } }, 503);
  }

  // Turnstile is optional in local development and mandatory once its secret is set.
  if (env.TURNSTILE_SECRET) {
    try {
      const token = request.headers.get("x-turnstile-token") || "";
      const ip = request.headers.get("cf-connecting-ip") || "";
      const verificationRequest = await fetch(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            secret: env.TURNSTILE_SECRET,
            response: token,
            remoteip: ip,
          }),
        },
      );
      const verification = await verificationRequest.json();

      if (!verification.success) {
        return json(
          { error: { message: "Human check failed - reload the page and try again." } },
          403,
        );
      }
    } catch {
      return json(
        { error: { message: "Human verification is temporarily unavailable." } },
        502,
      );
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
      return json(
        { error: { message: "You're planning fast! Give it a few minutes and try again." } },
        429,
      );
    }
    await env.TRIPS.put(windowKey, String(used + 1), { expirationTtl: 700 });
  } catch {
    return json(
      { error: { message: "Rate limiting is temporarily unavailable." } },
      503,
    );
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
    return json(
      { error: { message: "Research service is temporarily unavailable." } },
      502,
    );
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "Content-Type": "application/json" },
  });
}
