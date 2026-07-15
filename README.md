# OffScript — Cloudflare Pages + Functions

## Package baseline and DEV diagnostics

The deployable frontend now uses the complete v30 application baseline. It includes itinerary comparison, local phrasebooks, live mode, stop swaps with undo, rainproofing, group claims and voting, spend logging, day-image export, taste memory, recent-trip history, booking links, and calendar export.

To run the deterministic smoke test, open the app and enter trip code `DEV`. No external planning API calls are made. A green/red diagnostics panel verifies the application, itinerary workspace, stop cards, compare bar, phrasebook, trip-alert banner, and voting controls. Use **Run again** to repeat the test or **Copy report** to share the result.

Weekly venue-change alerts are displayed for shared trips when the cron worker has written `alert:CODE`. A traveler can jump to the affected venue, refresh that day, or dismiss the alert. Shared trips and alerts use network-first caching; the application shell and static assets remain available offline, with a dedicated offline recovery page.

The current server route remains named `/api/anthropic` for compatibility during migration. The approved lower-cost production target is DeepSeek via a server-only adapter; see `docs/research/2026-07-13-deepseek-api-for-offscript.md` for the researched model, privacy, schema-validation, and fallback requirements.

Your artifact, converted into a real website. The frontend is the same React app; three tiny serverless functions replace what the artifact sandbox used to provide:

| Function | Replaces | Does |
|---|---|---|
| `functions/api/anthropic.js` | direct browser → Anthropic calls | Proxies to Anthropic with **your API key kept server-side**, plus a per-IP rate limit (40 calls / 10 min) |
| `functions/api/trip/[code].js` | artifact shared storage (trips) | Saves/loads shared trips in Cloudflare KV, write-once codes, 120-day expiry |
| `functions/api/votes/[code].js` | artifact shared storage (votes) | Group vote tallies, merged server-side |

Site upgrades over the artifact: **real share links** (`yoursite.com/?t=KX7Q2M` auto-loads the trip — no code typing), and the mobile-app limitation is gone entirely: this works everywhere, including phones.

## Deploy (≈15 minutes)

1. **Prereqs:** a free [Cloudflare account](https://dash.cloudflare.com/sign-up) and Node 22+.

2. **Install & log in**
   ```bash
   npm install
   npx wrangler login
   ```

3. **Create the KV namespace** (stores trips, votes, rate-limit counters)
   ```bash
   npx wrangler kv namespace create TRIPS
   ```
   Copy the printed `id` into `wrangler.toml` where it says `PASTE_YOUR_KV_NAMESPACE_ID_HERE`.

4. **First deploy**
   ```bash
   npm run deploy
   ```
   Wrangler will ask to create the Pages project ("offscript") — say yes. You'll get a `*.pages.dev` URL.

5. **Set your Anthropic API key** (create one at console.anthropic.com → API keys)
   ```bash
   npx wrangler pages secret put ANTHROPIC_API_KEY --project-name offscript
   ```
   Paste the key when prompted. Redeploy once more (`npm run deploy`) so functions pick it up.

6. **Custom domain (optional):** Pages project → Custom domains → add `offscript.yourdomain.com`. Cloudflare handles TLS automatically.

7. **Local dev:** `npm run dev` for UI-only, or `npm run build && npm run preview` to run the functions locally too (uses a local KV; set the secret for local with `npx wrangler pages secret put` or a `.dev.vars` file containing `ANTHROPIC_API_KEY=sk-...`).

## Costs — know before you launch

- Cloudflare Pages, Functions, KV: **free tier covers you** far past hobby scale (100k function requests/day).
- **Anthropic API is the real cost — and it's now on YOUR key.** Each trip ≈ 6–7 calls, each allowed up to 3 web searches → roughly **$0.30–0.50 per trip** (web search is $10/1,000 searches + normal tokens).
- The per-IP rate limit in `anthropic.js` is your first defense. **Before sharing the link publicly**, add [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) (free, invisible CAPTCHA): render the widget before "Build", send its token with the request, verify it in `anthropic.js`. That plus the rate limit stops drain-bots cold.

## Levers you couldn't pull in the artifact

- **Raise `max_tokens`.** The artifact was hard-capped at 1000, which caused the truncation-salvage logic. Here `anthropic.js` allows up to 2000 — try changing the client's `max_tokens: 1000` to `1600` in `src/App.jsx` (`researchJSON`) and richer days stop truncating.
- **Firecrawl** (or any scraping API) is now possible: add its key as another secret and a `functions/api/scrape.js` — worth it if you want menu/hours verification beyond what web search returns.
- **Votes at scale:** KV is last-write-wins (fine for friend groups). If usage grows, port `votes/[code].js` to a Durable Object for atomic counting — it's a one-file change.
- **Monetization hookup:** add Stripe Payment Links + a `credits:{email}` KV counter checked in `anthropic.js`. Auth (Clerk/Supabase) slots in front of the same check.

## File map

```
index.html                 shell (Tailwind CDN for now; can move to a build later)
src/main.jsx               React mount
src/App.jsx                the full OffScript app (ported from the artifact)
functions/api/anthropic.js AI proxy + rate limit  ← your key lives here (as a secret)
functions/api/trip/[code]  shared trips (KV)
functions/api/votes/[code] group votes (KV)
wrangler.toml              Pages + KV binding config
```


## Turnstile (bot protection — add before sharing links publicly)

Without this, anyone who finds your URL can burn your Anthropic credits (~$0.40/trip). With it, an invisible check blocks bots; humans never see a challenge in most cases.

1. Cloudflare dashboard → **Turnstile** → *Add site* → domain: your `*.pages.dev` (and custom domain if any) → widget mode **Invisible**. Copy the **Site Key** and **Secret Key**.
2. Server secret:
   ```bash
   npx wrangler pages secret put TURNSTILE_SECRET --project-name offscript
   # paste the SECRET key when prompted
   ```
3. Client widget — in `index.html`, inside `<head>`:
   ```html
   <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
   ```
   and in `src/App.jsx`, before each call to `/api/anthropic`, get a token and send it as a header:
   ```js
   // once, near your fetch helper:
   async function turnstileToken() {
     if (!window.turnstile) return "";
     return await new Promise((res) => window.turnstile.render(document.createElement("div"), {
       sitekey: "PASTE_SITE_KEY_HERE", callback: res, "error-callback": () => res("")
     })) || "";
   }
   // then add to apiHeaders(): h["x-turnstile-token"] = await turnstileToken();
   ```
4. `npm run deploy`. The server skips the check entirely until `TURNSTILE_SECRET` exists — safe to deploy these files today and flip it on at launch.


## Installable offline app (PWA)

Already wired: `public/manifest.json` + `public/sw.js` + registration in `index.html`. After deploy, phones offer **Add to Home Screen**; the app shell and every trip loaded via `/api/trip/:code` are cached, so the itinerary opens with no signal (airplane mode, roaming off). Add `icon-192.png` / `icon-512.png` to `public/` for a proper home-screen icon. API calls (building/tweaking) still need a connection — viewing doesn't.

## Weekly trip re-check (cron worker scaffold)

`cron-worker/` is a separate Worker (cron triggers don't run on Pages). Every Monday it scans saved trips starting within 3 weeks, spends one small search per trip asking whether event/club/rez stops changed, and writes `alert:CODE` to KV. `functions/api/alert/[code].js` (already added) serves those alerts.

Arm it:
```bash
cd cron-worker
# paste the SAME KV namespace id as the main wrangler.toml
npx wrangler deploy
npx wrangler secret put ANTHROPIC_API_KEY
```
Cost: ~$0.02–0.05 per watched trip per week, only for trips inside the 3-week window. The v30 front end now displays these alerts with venue-jump, affected-day refresh, and dismissal actions.
