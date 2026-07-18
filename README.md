# OffScript

OffScript turns a group’s dates, tastes, budget, and accessibility needs into a practical trip plan. The React application includes interactive stop cards, comparison and revision tools, sharing, booking and spend tracking, weather-aware alternatives, phrasebooks, alerts, and offline trip access.

Release 1 adds magic-link accounts, trip credits, Stripe-hosted Checkout, weekly friends-and-family promotions, and operator controls. Checkout and promotions remain independently disabled until every sandbox and legal gate in the launch runbook passes.

## Local development

Use Node 22+.

```powershell
npm.cmd install
npm.cmd run dev
```

Open the local app with the exact query `?t=DEV` for deterministic diagnostics without an external planning-provider call. The green/red panel verifies the account boundary, credits, pricing, promotion controls, itinerary workspace, compare bar, phrasebook, alerts, voting, and interactive stop cards.

Before a change is released, run:

```powershell
npm.cmd run check
git diff --check
```

## Production deployment

Do not deploy from a partially configured workstation. Follow [the Release 1 launch runbook](docs/operations/release-1-launch-runbook.md) in order. Its required sequence is:

1. Create the US-region Supabase project, configure Auth URLs, then apply both migrations in filename order.
2. Create and verify the three Stripe sandbox prices, eligible wallets, signed webhook, refunds, and Stripe Tax settings.
3. Configure Cloudflare Pages public variables, server-only secrets, the `TRIPS` KV binding, Turnstile, and the custom domain.
4. Run the complete sandbox, replay, concurrency, security, legal, and DEV acceptance gates.
5. Deploy privately with `npm.cmd run deploy`. Enable billing and promotions independently only at the runbook checkpoints.

Release 1 runs on Cloudflare Pages and Pages Functions. Vercel is not part of Release 1; adding it later requires a separate deployment adapter and acceptance pass.

`wrangler.toml` deliberately defaults both `LAUNCH_BILLING_ENABLED` and `LAUNCH_PROMOTIONS_ENABLED` to `"false"`. Secret values and provider identifiers do not belong in Git. Use Cloudflare Pages settings or `npx wrangler pages secret put NAME --project-name offscript` exactly as documented in the runbook.

## Planning provider status

The compatibility route is currently `/api/anthropic`, and `ANTHROPIC_API_KEY` is a temporary server-only provider secret for Release 1. The lower-cost DeepSeek adapter remains planned for Release 2; do not place either provider key in Vite variables or browser code.

## Important paths

| Path | Purpose |
|---|---|
| `src/App.jsx` | Main trip-planning experience |
| `functions/api/` | Authenticated Cloudflare Pages Functions |
| `supabase/migrations/` | Transactional credits, purchases, promotions, and audit schema |
| `public/sw.js` | Offline shell and explicitly safe shared-trip caching |
| `docs/operations/release-1-launch-runbook.md` | Staged production setup, acceptance evidence, rollout, and rollback |

The service worker must never cache account, planning-job, Checkout, Stripe, promotion, or admin responses. Weekly trip alerts are stored under `alert:CODE`; shared trip data continues to use the `TRIPS` KV binding.
