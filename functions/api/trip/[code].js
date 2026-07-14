// GET  /api/trip/:code — load a shared trip
// PUT  /api/trip/:code — save a trip under a new code (write-once)
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const validCode = (c) => /^[A-Z2-9]{4,8}$/.test(c);
const TTL_DAYS = 120; // trips expire 4 months after sharing

export async function onRequestGet({ params, env }) {
  const code = String(params.code || "").toUpperCase();
  if (!validCode(code)) return json({ error: "bad code" }, 400);
  const v = await env.TRIPS.get(`trip:${code}`);
  if (!v) return json({ error: "not found" }, 404);
  return new Response(v, { headers: { "Content-Type": "application/json" } });
}

export async function onRequestPut({ params, env, request }) {
  const code = String(params.code || "").toUpperCase();
  if (!validCode(code)) return json({ error: "bad code" }, 400);
  const body = await request.text();
  if (body.length > 400_000) return json({ error: "too large" }, 413);
  try { JSON.parse(body); } catch { return json({ error: "not json" }, 400); }
  if (await env.TRIPS.get(`trip:${code}`)) return json({ error: "code exists" }, 409); // write-once
  await env.TRIPS.put(`trip:${code}`, body, { expirationTtl: 60 * 60 * 24 * TTL_DAYS });
  return json({ ok: true, code });
}
