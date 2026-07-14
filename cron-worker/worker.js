// OffScript weekly re-check — scans upcoming saved trips, asks Claude (1 search)
// whether any event/club/venue stop changed, writes alert:CODE for the app to show.
export default {
  async scheduled(event, env, ctx) {
    const list = await env.TRIPS.list({ prefix: "trip:", limit: 500 });
    const now = Date.now(), soonMs = 21 * 86400000;
    for (const key of list.keys) {
      try {
        const raw = await env.TRIPS.get(key.name);
        if (!raw) continue;
        const trip = JSON.parse(raw);
        const start = new Date((trip.form?.startDate || "") + "T12:00:00").getTime();
        if (!(start > now && start - now < soonMs)) continue; // only trips starting within 3 weeks
        const code = key.name.slice(5);
        const watch = (trip.days || []).flatMap((d) =>
          (d.stops || []).filter((s) => ["club", "activity"].includes(s.type) || s.rez)
            .map((s) => `${s.name} (${s.type}, ${d.date})`)
        ).slice(0, 8);
        if (!watch.length) continue;
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({
            model: "claude-sonnet-4-6", max_tokens: 400,
            tools: [{ type: "web_search_20250305", name: "web_search" }],
            messages: [{ role: "user", content: `Quick check for a ${trip.form.city} trip: are any of these closed, moved, or lineup-changed? ${watch.join("; ")}. Max 2 searches. Respond ONLY JSON: {"changed":[{"name":"...","note":"max 10 words"}]} — empty array if all fine.` }],
          }),
        });
        const data = await res.json();
        const text = (data.content || []).map((b) => b.text || "").join("");
        const m = /\{[\s\S]*\}/.exec(text);
        const changed = m ? (JSON.parse(m[0]).changed || []) : [];
        if (changed.length) {
          await env.TRIPS.put(`alert:${code}`, JSON.stringify({ at: now, changed }), { expirationTtl: 60 * 86400 });
        }
      } catch (e) { console.log("recheck failed for", key.name, e.message); }
    }
  },
};
