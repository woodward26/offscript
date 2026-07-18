# OffScript Release 1 private-launch runbook

Owner: Offscript
Support: offscriptai@proton.me
Launch market and data region: United States

This is an operator checklist, not authorization to deploy. Record the operator, UTC time, dashboard or command result, redacted screenshot/log location, and pass/fail result for every checkpoint. Never paste tokens, signing secrets, service-role keys, customer data, price IDs, project IDs, or account numbers into this file, Git, a browser variable, or acceptance evidence.

## 0. Stop conditions and release record

- [ ] Create a private release record containing commit SHA, build ID, previous known-good Cloudflare Pages deployment ID, operators, approvers, and evidence links.
- [ ] Confirm `npm.cmd run check` and `git diff --check` pass from the exact release commit.
- [ ] Confirm `LAUNCH_BILLING_ENABLED` and `LAUNCH_PROMOTIONS_ENABLED` are both exactly `false`. Missing, differently cased, boolean, or any other value is disabled.
- [ ] Confirm Offscript’s terms, privacy notice, acceptable-use policy, and refund policy have received qualified legal review for the intended US launch. Drafts and this runbook are not legal advice.
- [ ] Confirm offscriptai@proton.me is monitored and can receive replies before inviting anyone.
- [ ] Stop if credentials, qualified legal review, sandbox evidence, tax review, payout setup, domain/TLS, or an independent final code review is missing.

## 1. Supabase migration and account boundary

1. Create a dedicated production Supabase project in a US region. Record the region and project reference outside Git.
2. In Supabase Auth, set the production Site URL to the final HTTPS origin. Add only the intended HTTPS production callback and the controlled local-development callback to Redirect URLs. Remove wildcard and obsolete origins.
3. Apply the Supabase migration files once, in this exact order:
   1. `supabase/migrations/202607150001_launch_foundation.sql`
   2. `supabase/migrations/202607150002_admin_audit.sql`
4. Capture migration history and schema/RLS verification. Confirm anonymous access cannot read or mutate private account, purchase, credit, planning-job, promotion, or audit data; a signed-in user can access only owned rows; service-role operations remain server-only.
5. Through the Supabase administrator surface—not client code or SQL exposed to a browser—set one operator’s `app_metadata.role` to `admin`. Sign out/in and verify ordinary accounts cannot open promotion administration.
6. Verify one complete free trip per account, credit order (promotional, free, then paid), reservation/release, initial completion, two revisions, seven-day revision deadline, expiration, session changes, and failure recovery.

Evidence: Supabase migration history, RLS negative/positive test results, redacted admin-role record, and credit lifecycle test log.

## 2. Stripe sandbox catalog, wallets, tax, and payout readiness

1. In Stripe sandbox, create three one-time USD products/prices with exact totals:
   - 1 trip: **$4.99 USD**
   - 3 trips: **$11.99 USD**
   - 10 trips: **$29.99 USD**
2. Record the three price identifiers in the secrets/configuration register, never in this document. Map them to `STRIPE_PRICE_SINGLE`, `STRIPE_PRICE_THREE`, and `STRIPE_PRICE_TEN`.
3. Enable cards and Stripe’s dynamically eligible wallets. Keep PayPal disabled. Do not hard-code `payment_method_types` in Checkout Session creation.
4. Wallet availability is conditional: Apple Pay requires an eligible Apple device/browser, supported card, verified domain, and Stripe eligibility; Google Pay requires an eligible browser/device, supported card, and Stripe eligibility. Their absence on an ineligible device is not a failure. Link or other Stripe-managed methods may appear when eligible.
5. Select and document the reviewed Stripe Tax product/tax code and tax behavior for trip-planning digital services. Enable threshold monitoring for every jurisdiction in scope. A qualified tax professional must approve the configuration; do not assume Stripe Tax replaces registration or filing obligations.
6. Configure and verify the payout bank, business identity, statement descriptor, support contact, refund permissions, and least-privilege operator access before live mode.

Evidence: redacted product/price screenshots showing currency and totals, payment-method settings, tax approval, threshold monitoring, and payout readiness.

## 3. Signed webhook and Webhook replay

1. Create a Stripe sandbox webhook endpoint at the exact HTTPS path `/api/stripe/webhook`.
2. Subscribe to exactly these events:
   - `checkout.session.completed`
   - `charge.refunded`
3. Store the endpoint signing secret only as `STRIPE_WEBHOOK_SECRET` in Cloudflare Pages secrets.
4. Send an invalid signature and confirm no purchase or credit changes. Then send each valid event and verify the database transaction completes.
5. Webhook replay: replay each event, including concurrent duplicate deliveries, and confirm `stripe_events` makes processing idempotent—no duplicate purchases, credits, revocations, or review records.
6. Deliver events out of order. Confirm a refund for available credits revokes them, while any reserved or consumed credit routes the purchase to review without silently restoring or duplicating credit.
7. The billing rollout flag blocks new Checkout creation only. Keep the webhook reachable during rollout and Rollback so signed completions and refunds already in flight remain consistent.

Evidence: Stripe delivery IDs/status, redacted request/result logs, before/after purchase and credit rows, replay results, and refund/review result.

## 4. Cloudflare Pages, variables, bindings, and secrets

Create the `offscript` Pages project and a production `TRIPS` KV namespace/binding using the Cloudflare administrator surface. Keep binding identifiers out of Git. Set Node 22 for builds and use the repository build output `dist`.

Add each server secret interactively with this pattern; substitute only the name at the prompt and never put a value on the command line:

```powershell
npx wrangler pages secret put NAME --project-name offscript
```

Server-only secret names:

- `SUPABASE_SERVICE_ROLE_KEY`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `TURNSTILE_SECRET`
- `PROMO_CODE_SECRET`
- `ANTHROPIC_API_KEY` (temporary Release 1 provider)

Add non-secret server variables in Cloudflare Pages configuration:

- `OFFSCRIPT_ENV=production`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` (public anon key, also used by server-side session validation)
- `STRIPE_PRICE_SINGLE`
- `STRIPE_PRICE_THREE`
- `STRIPE_PRICE_TEN`
- `LAUNCH_BILLING_ENABLED=false`
- `LAUNCH_PROMOTIONS_ENABLED=false`

Add only these intentionally public Vite variables in Cloudflare Pages build settings:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_TURNSTILE_SITE_KEY`

Never use a `VITE_` name for service-role, Stripe, webhook, promotion, Turnstile-secret, or planning-provider credentials. Search the built `dist` output for secret-name/value leakage before deployment. The current Anthropic provider is temporary; DeepSeek remains a Release 2 server-only adapter after privacy, schema, reliability, and fallback acceptance.

## 5. Turnstile and private endpoint checks

1. Create a production Turnstile widget restricted to the final production domain and controlled preview domain.
2. Configure Turnstile in the Supabase Auth magic-link request flow, including origin and redirect restrictions.
3. Confirm each promotion redemption and each planning-job creation requires a fresh, single-use Turnstile token. Reuse, missing token, bad token, wrong hostname, and provider failure must fail closed without consuming credit or recording a redemption.
4. Confirm the planning-provider proxy rejects every request unless both a valid Supabase session and an authorized, owned planning-job ID are present. Verify cross-account job IDs, expired/released/completed jobs, and direct provider requests are rejected.
5. Confirm private endpoints return `Cache-Control: no-store` and are excluded from the service worker: account, planning jobs, provider proxy, Checkout, Stripe, promotion, and admin paths.

Evidence: redacted Turnstile hostname settings, negative/positive request matrix, provider-call spy/count showing zero calls on rejected requests, and cache headers.

## 6. Stripe sandbox and promotion acceptance matrix

Run on the candidate deployment with both launch flags enabled only in an isolated sandbox environment. Return them to false after testing.

- [ ] Successful Stripe sandbox card purchase for every package grants the exact units only after a signed webhook.
- [ ] Apple Pay succeeds on an eligible device/domain; record eligibility evidence if unavailable.
- [ ] Google Pay succeeds on an eligible device/browser; record eligibility evidence if unavailable.
- [ ] Checkout cancellation grants nothing and allows a safe retry.
- [ ] Duplicate webhook replay and concurrent duplicate delivery grant nothing extra.
- [ ] Refund of unused credits revokes them; refund involving consumed/reserved credit creates a review state.
- [ ] Consumed-credit review is visible to the operator and does not expose customer data to another account.
- [ ] Promo duplicate by the same account is rejected and grants no extra credit.
- [ ] Invalid codes and repeated attempts never reveal the active code or secrets.
- [ ] A valid promotion grants exactly 3 trips, each with two revisions, expiring after 90 days.

### Promotion cap concurrency

For a fresh Eastern-time week, run **26 concurrent redemption** requests from 26 distinct test accounts with valid fresh Turnstile tokens and the same current code. Promotion cap acceptance requires exactly 25 successful accounts, exactly one full/rejected response, `redemption_count=25`, and exactly 75 promotional credit units. Repeat the query to prove no account received duplicates. Verify the week rotates at Monday 00:00 America/New_York across both EST and EDT test dates. Exercise emergency rotation and confirm the prior revision cannot redeem.

Evidence: sanitized request/result table, database counts, Eastern boundary cases, and emergency-rotation audit row.

## 7. Domain, TLS, legal, and security gate

1. Add the Custom domain to Cloudflare Pages, validate DNS ownership, and wait for a valid publicly trusted TLS certificate.
2. Force HTTPS; verify HTTP redirects; verify no mixed content; verify HSTS and other intended security headers; and test the final origin on desktop and mobile.
3. Add the exact final origin to Supabase Auth redirects, Turnstile hostnames, Stripe Checkout/wallet domain registration, and webhook configuration. Remove temporary origins that are no longer required.
4. Confirm qualified legal review is complete, policy links are reachable, Offscript and offscriptai@proton.me appear consistently, and the refund workflow can meet the published policy.
5. Confirm Stripe Tax code, threshold monitoring, payout bank, support inbox, incident owner, and refund operator are ready.

Evidence: TLS report, redirect/security-header results, final-origin matrix, signed legal approval reference, support test, tax/payout sign-off.

## 8. Private deployment and acceptance evidence

Only after sections 0–7 pass:

1. Keep production `LAUNCH_BILLING_ENABLED=false` and `LAUNCH_PROMOTIONS_ENABLED=false`.
2. Deploy the exact reviewed commit privately:

   ```powershell
   npm.cmd run deploy
   ```

3. Record commit SHA, Cloudflare deployment ID, build log, variables (names and redacted state only), and previous deployment ID.
4. Open the deployed URL and run DEV diagnostics. Capture the green report on desktop and mobile, keyboard/focus behavior, reduced motion, interactive cards, compare bar, phrasebook, alert deep-link, offline recovery, and icon installation.
5. Re-run authentication, ownership, no-store, service-worker exclusion, schema/RLS, promotion concurrency, and Stripe sandbox acceptance against the deployed code.
6. Obtain go-live approval. Set `LAUNCH_BILLING_ENABLED=true` while promotions remain false. Verify only exact lowercase string `true` enables Checkout.
7. Perform one live **$4.99** purchase with an authorized operator account. Verify the signed live webhook, one credit grant, receipt/support details, and ledger reconciliation. Immediately perform and verify the live refund, including credit revocation or review handling.
8. If the purchase/refund and monitoring are clean, decide separately whether to keep billing enabled. Enable `LAUNCH_PROMOTIONS_ENABLED=true` only after its independent approval and a fresh-code verification. Record each flag change and approver.

Never enable a flag merely because deployment succeeded. Never make a live charge before all earlier gates pass.

## 9. Rollback

Rollback triggers include authentication/ownership failure, credit mismatch, unsigned or duplicate credit grants, refund inconsistency, secret exposure, unexpected provider spend, promotion over-cap, legal/tax/support failure, or elevated error rate.

1. Immediately set `LAUNCH_BILLING_ENABLED=false` to stop new Checkout creation and `LAUNCH_PROMOTIONS_ENABLED=false` to stop redemption and promotion mutations. Confirm each disabled route returns a user-safe 503 with `Cache-Control: no-store` before authentication, Turnstile, database, or provider work.
2. Preserve account access, existing credits, signed webhook processing, refund handling, audit logs, and evidence. Do not delete or rewrite transactional records.
3. In Cloudflare Pages, deploy/roll back to the recorded previous known-good deployment. Do not rebuild an unreviewed branch as a substitute.
4. Re-run health, Auth, ownership, no-store, provider rejection, and data-integrity checks. Confirm the two flags remain false after rollback.
5. Notify the incident owner and support inbox, preserve logs, reconcile Stripe and Supabase, and document impact, timeline, remediation, and the approval required to retry.

## 10. Release completion record

Release 1 is accepted only when every checkbox and evidence link above is complete, all automated checks and the independent final code review pass, Supabase migration/RLS and transactional concurrency are proven in a sandbox and production, wallet eligibility is evidenced, one authorized live purchase/refund succeeds, and billing/promotions have an explicit recorded final state. Otherwise the private deployment may remain accessible for non-monetized testing, but the corresponding launch flags stay false.
