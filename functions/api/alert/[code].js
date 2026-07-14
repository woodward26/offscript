// GET /api/alert/:code — returns weekly-recheck alerts written by the cron worker (or null)
export async function onRequestGet(context) {
  const code = (context.params.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  if (!code) return new Response("null", { headers: { "Content-Type": "application/json" } });
  const v = await context.env.TRIPS.get(`alert:${code}`);
  return new Response(v || "null", { headers: { "Content-Type": "application/json" } });
}
