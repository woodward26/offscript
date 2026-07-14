// GET  /api/votes/:code — current vote tallies for a shared trip
// POST /api/votes/:code — { vid: "d0s1", delta: 1 | -1 } merged server-side
// KV is last-write-wins; for a friend group this is fine. If OffScript grows,
// migrate this one file to a Durable Object for strict atomic counts.
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const validCode = (c) => /^[A-Z2-9]{4,8}$/.test(c);

export async function onRequestGet({ params, env }) {
  const code = String(params.code || "").toUpperCase();
  if (!validCode(code)) return json({ error: "bad code" }, 400);
  const v = await env.TRIPS.get(`votes:${code}`);
  return new Response(v || "{}", { headers: { "Content-Type": "application/json" } });
}

export async function onRequestPost({ params, env, request }) {
  const code = String(params.code || "").toUpperCase();
  if (!validCode(code)) return json({ error: "bad code" }, 400);
  if (!(await env.TRIPS.get(`trip:${code}`))) return json({ error: "no such trip" }, 404);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad body" }, 400); }
  const vid = String(body.vid || "");
  const delta = body.delta === -1 ? -1 : 1;
  if (!/^d\d{1,2}s\d{1,2}$/.test(vid)) return json({ error: "bad vid" }, 400);

  let cur = {};
  try { cur = JSON.parse((await env.TRIPS.get(`votes:${code}`)) || "{}"); } catch {}
  cur[vid] = Math.max(0, (cur[vid] || 0) + delta);
  await env.TRIPS.put(`votes:${code}`, JSON.stringify(cur), { expirationTtl: 60 * 60 * 24 * 120 });
  return json(cur);
}
