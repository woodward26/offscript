# OffScript Paid Launch and Next-Generation Features Design

**Date:** 2026-07-15
**Status:** Approved product and technical design; awaiting written-spec review

## 1. Objective

Turn the current OffScript v30 travel-planning prototype into a production-ready, worldwide, pay-per-trip service. The launch must preserve the fast, personality-led planning experience while adding secure identity, payments, promotional access, verified live travel data, collaborative trip operations, and trustworthy cost controls.

The initial commercial offer is:

- One complete free trip for every verified new account.
- One paid trip for $4.99.
- Three paid trips for $11.99.
- Ten paid trips for $29.99.
- Every trip includes one complete itinerary and two AI revisions available for seven days after successful generation.
- Unused paid credits never expire.

The product is operated from the United States, charges in USD, and supports trip destinations worldwide.

## 2. Approved Product Decisions

### 2.1 Identity

- Users authenticate with an email magic link.
- Passwords are not collected or stored by OffScript.
- Supabase Auth provides magic-link delivery, session management, and user identity.
- The browser receives only Supabase's public client configuration. The Supabase service-role secret remains server-side.
- Cloudflare Functions validate the signed Supabase access token before reading or changing private data.

### 2.2 Payments

- Stripe-hosted Checkout processes one-time purchases.
- Stripe dynamically presents eligible cards, Apple Pay, Google Pay, and Link.
- PayPal is excluded from the first US launch because direct PayPal support would require a second checkout, webhook, refund, dispute, and reconciliation system.
- The payment architecture uses a provider-neutral credit ledger so PayPal can be added later without changing trip entitlements.
- Credits are granted only from a verified Stripe webhook, never from the checkout return URL or browser state.

### 2.3 Refunds

- Unused paid credits may be refunded within 14 days of purchase.
- A consumed credit is non-refundable unless OffScript failed to provide a usable itinerary.
- Technical generation failures automatically release the reserved credit.
- Refunds revoke the associated unused paid credits.
- A refund request involving already-consumed credits is placed in manual review.
- Promotional and free credits have no cash value and are non-refundable.

### 2.4 Weekly Friends-and-Family Promotion

- A new promotion code activates every Monday at 12:00 a.m. America/New_York time.
- A weekly code expires Sunday at 11:59:59 p.m. America/New_York time.
- Each weekly code may be redeemed by at most 25 verified accounts.
- Each verified account may redeem a given weekly code once.
- A successful redemption grants three promotional trip credits.
- Every promotional trip includes two revisions with the same seven-day revision window as a paid trip.
- Promotional credits expire 90 days after redemption.
- The administrator may disable or emergency-rotate the active weekly code.
- Rotation does not revoke credits that were already redeemed.

### 2.5 Destination Coverage and Data

- Checkout remains USD-only at launch.
- Trip planning supports destinations worldwide.
- DeepSeek is the primary planning model, not the source of truth for changing travel facts.
- Google Places supplies destinations, venues, addresses, coordinates, hours, ratings, and relevant accessibility attributes.
- Google Weather supplies live forecast data when the itinerary date is within the supported forecast range.
- Brave Search checks official venue, tourism, transit, event, and public-safety sources.
- Every changing factual claim displayed as verified retains a source URL, provider, and retrieval timestamp.
- A server-enforced research budget targets no more than $0.75 in AI and data cost per completed itinerary, excluding payment-processing fees.

## 3. Scope and Release Boundaries

The work is delivered in four releases. Each release must pass its acceptance checks before the next becomes the production default.

### Release 1: Launch Foundation

- Cloudflare production deployment.
- Supabase magic-link accounts.
- Free-trip grant and transactional credit ledger.
- Stripe Checkout and webhooks.
- Weekly friends-and-family promotion system and private admin view.
- App icon package and install metadata.
- Expandable itinerary stop cards.
- Existing shared-trip alert banner polish and stop-card deep linking.

### Release 2: Smarter Planning

- DeepSeek provider adapter.
- Google Places, Google Weather, and Brave Search adapters.
- Runtime itinerary validation and evidence model.
- Optional per-person budget cap.
- Mobility and accessibility filters.
- Allergy verification.
- Locals strictness.

### Release 3: During-the-Trip Tools

- Live wet-weather reshuffle with Undo.
- Schematic SVG day map.
- Booking tracker.
- City safety card.
- Remix this trip.

### Release 4: Group Money

- Named traveler profiles.
- Expense and payer logging.
- Per-expense participant selection.
- SettleUp balances and minimum practical repayment suggestions.
- Shared synchronization and permissions.

## 4. Architecture

### 4.1 Hosting and Services

| Concern | Service | Responsibility |
|---|---|---|
| Web application | Cloudflare Pages | Serve the React application and static assets. |
| Server API | Cloudflare Pages Functions | Authenticate requests, enforce entitlements, call providers, process Stripe webhooks, and protect secrets. |
| Authentication | Supabase Auth | Email magic links and user sessions. |
| Transactional data | Supabase Postgres | Users, trips, credit ledger, payments, promo redemptions, bookings, travelers, and expenses. |
| Checkout | Stripe Checkout | Cards, Apple Pay, Google Pay, and Link. |
| AI planning | DeepSeek API | Rank evidence and produce validated itinerary JSON. |
| Places and time zones | Google Maps Platform | Venue discovery and changing place facts. |
| Forecasts | Google Weather | Destination-local weather facts. |
| Web verification | Brave Search API | Targeted source discovery and freshness checks. |
| Scheduled work | Cloudflare Cron Worker | Weekly venue checks and promotion-week maintenance. |

Cloudflare KV remains available for public shared-trip cache keys and the existing `alert:CODE` contract during migration. New private and transactional features use Postgres rather than KV because credit balances, redemption caps, payments, bookings, and expenses require atomic changes.

### 4.2 Frontend Module Boundaries

The current monolithic `src/App.jsx` is decomposed without changing the approved visual direction:

- `features/auth`: magic-link request, callback, session, and account menu.
- `features/billing`: pricing, credit balance, Checkout launch, purchase history, and refund entry point.
- `features/promotions`: redemption UI and admin-only weekly-code dashboard.
- `features/planner`: trip form, preferences, budget cap, accessibility, and locals strictness.
- `features/itinerary`: day workspace, expandable stop cards, Travel Essentials, evidence, and revisions.
- `features/weather`: live forecast state and rain reshuffle.
- `features/maps`: schematic day map.
- `features/bookings`: reservable-stop state and readiness summary.
- `features/safety`: sourced destination-safety facts.
- `features/remix`: privacy-safe trip cloning.
- `features/settlement`: travelers, expenses, and SettleUp calculations.
- `features/alerts`: the existing shared alert banner and alert-to-stop navigation.
- `lib/api`: typed browser-to-server requests.
- `lib/schemas`: shared runtime validation for forms, trips, evidence, provider output, and mutations.

Each module exposes a narrow public interface. Provider-specific payloads do not leak into UI components.

### 4.3 Server Module Boundaries

- `auth`: validate Supabase JWTs and administrator claims.
- `credits`: grant, reserve, consume, release, expire, refund, and audit credits.
- `checkout`: create allow-listed Stripe Checkout Sessions.
- `webhooks/stripe`: verify signatures and process events idempotently.
- `promotions`: compute, validate, rotate, disable, and redeem weekly codes.
- `planning`: orchestrate research, cost budgets, model calls, validation, retry, persistence, and credit settlement.
- `providers/deepseek`: model request/response adapter.
- `providers/google-places`: field-masked place and timezone lookup.
- `providers/google-weather`: forecast adapter.
- `providers/brave`: focused web-search adapter.
- `trips`: ownership, sharing, revisions, Remix, and public-safe serialization.
- `bookings`: booking status and private confirmation data.
- `expenses`: expense mutations and settlement calculations.
- `admin`: promotion metrics, provider health, cost metrics, and manual refund review.

## 5. Core Data Model

### 5.1 Profiles

Each authenticated user has a profile keyed by the Supabase user ID. It stores account creation time, display name when supplied, administrator status, free-trip grant time, and account-deletion state. Email remains in the authentication system and is not copied into itinerary or provider payloads.

### 5.2 Credit Ledger

Credits are represented by an append-only ledger and server-computed balance. Every entry includes:

- User ID.
- Signed amount.
- Credit class: free, paid, or promotional.
- Operation: grant, reserve, consume, release, expire, refund, revoke, or adjustment.
- Source reference such as payment, promotion redemption, trip job, or administrator adjustment.
- Idempotency key.
- Creation time and optional expiration time.

The database performs credit reservation and balance validation in one transaction. The browser never writes ledger entries directly.

Credit spending order is promotional credits closest to expiration, then the free credit, then paid credits. A paid credit is never consumed while an eligible promotional or free credit is available.

### 5.3 Planning Jobs and Revision Entitlements

A planning job records its user, trip, reserved ledger entry, provider-cost budget, state, failure category, and resulting itinerary version. Valid states are `reserved`, `researching`, `planning`, `validating`, `completed`, `failed`, and `released`.

The credit is consumed only when a complete itinerary passes validation and is persisted. Failure releases the reservation exactly once.

Each completed trip stores two revision entitlements and a revision deadline exactly seven days after initial successful completion. A revision is consumed only after its replacement itinerary version passes validation and is saved. The included wet-weather reshuffle does not consume a revision.

### 5.4 Payments

Stripe products and prices are allow-listed on the server:

- One credit for $4.99.
- Three credits for $11.99.
- Ten credits for $29.99.

Purchase records store the Stripe customer, Checkout Session, Payment Intent, price, quantity, amount, currency, payment state, and associated credit-grant ledger entry. Full card data is never stored.

The Stripe event ID is unique in the webhook-event table. Duplicate or out-of-order events return success after the previously committed outcome is read.

### 5.5 Promotions

A promotion-week record contains the America/New_York week start, code revision, active state, redemption limit of 25, redemption count, and emergency-rotation time.

The visible code is derived server-side from a secret, the local week identifier, and the revision. The derivation secret is a Cloudflare secret. Validation uses constant-time comparison. The plaintext code is not stored in the browser bundle or database.

A redemption table has a uniqueness constraint on user and promotion week. The database transaction checks active state, expiration, existing redemption, and the 25-account cap before granting three expiring promotional credits.

### 5.6 Trips and Evidence

A trip stores owner, share code, destination, dates, form preferences, selected settlement currency, current itinerary version, revision state, and sharing status.

Every changing fact can attach evidence with:

- Provider.
- Source URL.
- Retrieval time.
- Field name.
- Normalized value.
- Confidence: verified, partial, uncertain, or conflicting.

Public shared-trip serialization excludes owner identity, traveler-private data, expenses, payment references, confirmation references, and private notes.

### 5.7 Travelers, Bookings, and Expenses

- Travelers may be account-linked or organizer-managed guest names/nicknames.
- A shared visitor may claim one unclaimed traveler profile.
- Booking records contain stop, status, organizer-only confirmation reference, booking date, note, creator, and sharing flag.
- Expenses contain amount, the single trip settlement currency, payer, included travelers, category, date, stop reference when applicable, note, creator, and audit timestamps.
- The organizer and expense creator may edit an expense. All accepted trip members may view the ledger.

## 6. User Flows

### 6.1 First Free Trip

1. A visitor may explore the planner and a sample itinerary without signing in.
2. Clicking **Build my trip** requests authentication if no valid session exists.
3. The user follows a one-time magic link.
4. Account creation atomically grants one non-expiring free credit if one was never granted to that Supabase user.
5. The saved planner draft resumes.
6. Starting generation reserves the free credit.
7. A valid persisted itinerary consumes it; a technical failure releases it.

### 6.2 Paid Purchase

1. A user with no available credits sees the three approved packages.
2. The server creates a Checkout Session for an allow-listed package and authenticated user.
3. Stripe dynamically displays eligible cards, Apple Pay, Google Pay, and Link.
4. The success return page shows a processing state and polls the authenticated balance endpoint.
5. The Stripe webhook verifies its signature and grants credits atomically.
6. The unfinished planner draft resumes when the balance update is visible.

The return URL never grants credits, even if it contains a valid Checkout Session identifier.

### 6.3 Weekly Promotion Redemption

1. A verified user opens **Redeem a code** and enters the weekly code.
2. Turnstile and per-account/IP rate limits run before validation.
3. The server normalizes the code, performs constant-time validation, and runs the atomic redemption transaction.
4. Success grants three promotional credits expiring after 90 days and displays the expiration date.
5. Invalid, expired, disabled, already-used, and fully-redeemed codes return distinct user-safe messages without revealing the correct code.

### 6.4 Revision

1. A completed trip shows the remaining revision count and deadline.
2. The user submits a bounded revision request.
3. The server checks ownership and entitlement, then creates a revision job.
4. The current version remains visible during work.
5. A valid replacement becomes the current version and consumes one entitlement.
6. Failure preserves the prior version and entitlement.

## 7. Planner Intelligence

### 7.1 Budget Guardrail

- The planner accepts an optional numeric total on-trip cap per person.
- The cap covers food, activities, nightlife, and local transportation.
- Flights and lodging are explicitly excluded.
- The selected display currency is stored with the cap.
- The planner prompt receives a hard constraint that estimated per-person ground spend must stay at or below the cap.
- Server validation compares the normalized estimate with the cap.
- Travel Essentials shows estimated spend versus cap.
- Below 85% uses the normal state, 85% through 100% uses amber, and above 100% uses red.
- Tapping an amber or red readout offers cheaper replacements.
- An over-cap plan may be shown only when the UI clearly states that the constraint could not be satisfied and offers a no-cost corrective regeneration before credit consumption. A plan that remains over cap is not treated as a successfully delivered itinerary unless the user explicitly accepts it.

### 7.2 Mobility and Accessibility

The planner exposes Step-free routes, Wheelchair-friendly, Stroller-friendly, and Minimal walking chips. Selected needs are hard constraints for stops and transfers.

Every relevant stop and route carries an accessibility status of verified, partial, or unverified. Missing evidence is never presented as accessible. A contradiction or known inaccessible transfer produces a visible warning and replacement action.

Minimal walking affects neighborhood clustering, route selection, transfer count, and daily walking estimates. It does not merely add an accessibility label.

### 7.3 Allergy Verification

The existing research pass adds a structured `dietaryVerification` (`dw`) field to food stops without an extra model call. The field contains the applicable group needs, status, evidence, and contact/menu URL.

Statuses are verified, uncertain, conflicting, and not applicable. Uncertain or conflicting food stops show a red warning chip and a direct verification action. The product never states that a venue is allergy-safe based solely on model knowledge or cuisine type.

### 7.4 Locals Strictness

- **Greatest hits OK:** iconic and popular attractions may be selected when they fit.
- **Balanced:** each day mixes recognizable highlights with current local favorites.
- **Deep cuts only:** heavily touristed venues are avoided unless uniquely relevant and no credible local alternative satisfies the request.

The setting influences candidate ranking and itinerary composition but never overrides safety, accessibility, dietary, opening-hours, or budget constraints.

## 8. Itinerary Stop Card Interaction

Only itinerary stop cards receive the full card-level accordion interaction. Other panels continue to use explicit buttons, links, fields, and chips.

### 8.1 Collapsed State

- Time and stop number.
- Venue name and category.
- Estimated per-person cost.
- Booking status.
- Allergy and accessibility warnings.
- Research-confidence indicator.

### 8.2 Expanded State

- Why the stop fits the group.
- Current hours and evidence links.
- Transit from the preceding stop.
- Dietary and accessibility detail.
- Reservation action and **Mark booked**.
- Optional confirmation reference control.
- Log spend and payer claim.
- Vote, move earlier, move later, replace, and remove actions.

The entire card header is a semantic button. Opening a stop closes the previously open stop in the same day. Deep links from alerts or map pins open and focus the target stop. Destructive actions remain separate explicit controls.

Expansion uses a short height-and-fade transition aligned with the supplied dark-violet reference recording. Keyboard focus is visible, touch targets are at least 44 CSS pixels where practical, and `prefers-reduced-motion` disables nonessential motion.

## 9. During-the-Trip Tools

### 9.1 Live Weather Reshuffle

- The feature appears only when an itinerary day equals the current date in the destination's timezone.
- A wet-day state requires a provider forecast that crosses the configured precipitation probability or accumulation threshold.
- **Reshuffle today** replaces unsuitable outdoor stops using the existing rainproofing rules and current evidence.
- One wet-weather reshuffle per trip day is included and does not consume a revision.
- The previous day version is retained and **Undo** restores it.
- A provider outage or uncertain forecast suppresses the automatic wet claim and offers manual rainproofing instead.

### 9.2 Schematic Day Map

- A self-contained north-up SVG plots approximate latitude and longitude.
- Pins are numbered in itinerary order and joined by a dashed path.
- A legend provides time and stop names.
- Tapping or activating a pin opens the corresponding stop card.
- A textual ordered route is available to assistive technology.
- The card states: **Schematic—not turn-by-turn navigation.**
- Missing or identical coordinates degrade to an ordered vertical schematic rather than producing overlapping or misleading geometry.

### 9.3 Booking Tracker

- Reservable stops provide **Mark booked**.
- A booking may include a date, organizer-only confirmation reference, and note.
- The user deliberately chooses whether a note or reference is shared.
- The itinerary shows **Reservations locked: X of Y**.
- Shared booking status is available through the trip API; private confirmation content is excluded from shared payloads and offline caches.

### 9.4 City Safety Card

Travel Essentials includes:

- Local emergency number.
- Nearest known emergency department based on the itinerary anchor.
- Tap-water guidance.
- One documented common visitor scam.

Each fact requires a source and retrieval time. Missing or conflicting evidence produces an unavailable/verify state rather than model-generated certainty. Emergency calling requires a confirmation step. The nearest-emergency-department link is guidance, not a guarantee of service availability, and the card includes an appropriate emergency disclaimer.

### 9.5 Remix This Trip

Remix copies destination, crew composition, trip preferences, accessibility needs, locals strictness, and budget style into the authenticated user's planner.

It clears dates, traveler identities, expenses, votes, confirmation references, private notes, payment data, and ownership metadata. The user reviews the cloned inputs before spending a credit. Remix does not copy another user's paid entitlement.

## 10. SettleUp

### 10.1 Traveler Setup

Planning keeps the current quick crew counts. After trip creation, the organizer may add traveler names or nicknames. Guests do not need accounts. A shared-trip visitor may claim one unclaimed traveler profile.

### 10.2 Expense Entry

- Every trip has one organizer-selected settlement currency.
- An expense records amount, payer, included travelers, date, category, optional stop, and note.
- All current travelers are included by default and may be excluded individually.
- Stop-card **Log spend** preselects the stop and itinerary day.
- A receipt in another currency may retain its original amount, but the organizer enters the converted amount used for settlement.
- OffScript does not present organizer-entered conversion as a live guaranteed exchange rate.

### 10.3 Calculation

For every expense, the amount is divided equally among included travelers, with deterministic smallest-unit rounding. Each traveler has total paid, total share, and net position. Positive net means the traveler is owed money; negative net means the traveler owes money.

The settlement algorithm matches debtors to creditors to produce a small practical set of transfers while preserving exact totals. The panel displays:

- Paid.
- Fair share.
- Owes or is owed.
- Suggested repayments.

Editing or deleting an expense recalculates the ledger immediately. The calculation is deterministic and independently unit tested.

## 11. Alerts, Icons, and Visual Direction

### 11.1 Alert Banner

The existing alert flow remains the canonical contract:

- The cron worker writes `alert:CODE` to shared storage.
- The API reads and normalizes the alert.
- A dismissible banner renders at the top of results.
- The alert can jump to the affected venue or refresh the affected day.

The enhancement is deep linking: a venue alert expands and focuses the matching stop card. Alert absence, malformed data, offline state, or stale dismissal storage never blocks itinerary rendering.

### 11.2 App Icons

One vector master uses:

- Coral-to-violet gradient.
- Bold white `OS` monogram.
- Location-pin dot accent.
- Maskable safe area.

The build contains generated `icon-192.png`, `icon-512.png`, and `apple-touch-icon.png`. The manifest references the 192 and 512 icons, including maskable purpose where supported. `index.html` links the manifest and Apple touch icon and declares the matching theme color.

### 11.3 Visual System

The supplied reference recording establishes the direction:

- Deep violet background.
- Layered purple surfaces.
- Coral-to-pink active accents.
- Compact rounded chips with unmistakable selected states.
- Soft borders and restrained glow.
- Responsive single-column mobile layout.
- Short, purposeful transitions.

Contrast, keyboard focus, readable type size, touch targets, and reduced motion take priority over decorative density.

## 12. Admin Experience

The private administrator area requires an authenticated administrator claim and provides:

- Current weekly promotion code.
- America/New_York activation and expiration times.
- Redemption count out of 25.
- Promotional credits granted, consumed, and expired.
- Disable and emergency-rotate actions.
- Promotion redemption audit.
- Stripe webhook health.
- Planning-provider health, latency, and cost summaries.
- Manual review queue for refund requests involving consumed credits.

Admin mutations require recent authentication, server-side authorization, CSRF-safe request handling, and an audit event. There is no client-side-only administrator gate.

## 13. AI Orchestration and Validation

### 13.1 DeepSeek Profile

The implementation targets `deepseek-v4-flash` with thinking disabled for ordinary planning, revisions, rainproofing, and Remix. `deepseek-v4-pro` is reserved for one repair attempt when Flash output fails validation or when a later premium tier explicitly uses it. Model identifiers and prices must be rechecked against official documentation immediately before release.

The key is stored as `DEEPSEEK_API_KEY` in Cloudflare secrets. The browser never receives it. A pseudonymous user ID, never an email, is sent to the provider.

### 13.2 Research Flow

1. Validate and normalize the planner form.
2. Reserve a credit.
3. Establish the destination, timezone, dates, and research-call budget.
4. Retrieve place candidates with minimal Google field masks.
5. Retrieve weather when the date range supports it.
6. Run focused Brave searches for facts that require official web evidence.
7. Pass structured candidates and evidence to DeepSeek.
8. Parse JSON and validate the complete itinerary schema.
9. Validate hard budget, accessibility, dietary, date, duplication, URL, coordinate, and pacing rules.
10. Retry once with compact validation errors or use Pro for a bounded repair.
11. Persist the valid result and consume the reservation.
12. Release the reservation on terminal failure.

### 13.3 Cost Controls

- Every planning job has an explicit provider-call and dollar budget.
- Stable prompts and schemas lead provider-specific content to improve context-cache reuse.
- Destination/date research results may be cached server-side when provider terms permit, with source-specific freshness limits.
- The orchestrator stops optional searches before exceeding the budget and lowers confidence rather than inventing missing facts.
- Cost telemetry records tokens, cache hits, provider calls, and estimated spend without prompt or itinerary content.

## 14. Security and Privacy

- Collect only email, user-supplied trip preferences, account entitlements, and necessary operational records.
- Do not request or store passport data, booking documents, medical records, exact home addresses, or children's identifying information.
- Translate accessibility needs into planning constraints before provider calls.
- Stripe handles card data; OffScript stores only Stripe references and transaction metadata.
- DeepSeek receives only the planning facts required to produce the itinerary. Emails, names, confirmation references, expenses, and payment data are excluded.
- The Privacy Policy discloses Cloudflare, Supabase, Stripe, Google, Brave, and DeepSeek processing, including relevant international processing.
- The UI discloses that itineraries are AI-generated and that changing or consequential facts must be rechecked.
- Account deletion removes private trip, booking, and expense data within 30 days. Minimal financial records required for tax, fraud, refund, or accounting obligations are retained separately for the legally required period.
- Operational logs are retained for 30 days unless an active security investigation requires longer retention.
- Promotion audit data is retained for 12 months for abuse analysis.
- Secrets exist only in managed server-secret stores and are rotated after suspected exposure.
- Turnstile and rate limits protect account creation, promotion redemption, generation, revision, and public-share endpoints.

## 15. Legal and Business Launch Requirements

Before live payments:

- Complete Stripe business onboarding and payout-bank verification.
- Use a dedicated support email.
- Prefer an EIN and separate business bank account.
- Publish Terms of Service, Privacy Policy, Refund Policy, Acceptable Use Policy, and AI/travel disclaimer.
- Configure the appropriate Stripe product tax code.
- Collect sufficient billing-location data for threshold monitoring.
- Enable Stripe Tax threshold monitoring and have an accountant confirm registrations and product classification.
- Have qualified counsel or a legal service review the final policies.

The product begins with privacy-friendly operational and funnel analytics. Advertising trackers are excluded from the initial launch.

## 16. Offline and Service-Worker Rules

- The application shell, icon assets, and explicitly public static assets may be cache-first.
- Public shared-trip and alert responses may use bounded network-first caching.
- Authentication, credit, payment, promotion, admin, booking-confirmation, traveler-private, expense, and refund endpoints must use `Cache-Control: no-store` and are never inserted into the service-worker cache.
- Signing out clears private in-memory state and any intentionally stored private offline state.
- Offline mode may display a previously opened public/shared itinerary, but cannot generate, buy, redeem, revise, book, log expenses, or claim a traveler.

## 17. Error Handling

- Authentication failures preserve the planner draft and offer a fresh magic link.
- Checkout cancellation returns to the pricing panel without changing credits.
- Webhook delay shows payment processing and retries the balance read without granting browser-side credit.
- Duplicate webhooks return the committed result.
- Credit reservation conflicts return a fresh balance and never create a planning job.
- Provider 429, 500, and 503 failures use bounded exponential backoff with jitter and a total deadline.
- Provider 400, 401, 402, and 422 failures are not blindly retried.
- Invalid, empty, truncated, filtered, or malformed model output receives one bounded repair attempt.
- Terminal planning failure releases the reservation and shows a retry action.
- A partial itinerary is not charged unless it meets the defined usable-itinerary schema and the user explicitly accepts a disclosed constraint exception.
- Weather, map, safety, and alert enhancements fail independently and never hide a valid itinerary.
- Promotion errors never reveal the current code or remaining guesses.
- Settlement rounding and inconsistent traveler changes fail closed and request organizer review rather than silently changing totals.

## 18. Verification Strategy

### 18.1 Unit Tests

- Credit ordering, balance, reservation, release, expiry, refund, and idempotency.
- Promotion-week boundaries in America/New_York, daylight-saving transitions, code rotation, one-per-user uniqueness, and the 25-account cap.
- SettleUp equal splits, exclusions, rounding, edited expenses, and repayment minimization.
- Budget thresholds and hard-cap validation.
- Accessibility and dietary status normalization.
- Day-map normalization, missing coordinates, and identical coordinates.
- Rain threshold and destination-local current-day logic.
- Remix exclusion of all private fields.

### 18.2 API and Integration Tests

- Magic-link-protected endpoints with valid, expired, and malformed JWTs.
- One free grant under concurrent first-login requests.
- Stripe signature verification, duplicate events, out-of-order events, successful purchase, cancellation, refund, and consumed-credit manual review.
- Concurrent redemption attempts at the weekly cap.
- DeepSeek valid JSON, invalid JSON, truncation, timeout, 429, 500, 503, and repair fallback.
- Provider cost-budget enforcement.
- Booking and expense authorization.
- Private-field exclusion from public shared-trip payloads.
- `no-store` headers on every private endpoint.

### 18.3 UI and Accessibility Tests

- Magic-link draft recovery.
- Pricing-package selection and payment-processing return state.
- Promo success, expiry, cap, disabled, and already-used messages.
- Stop-card accordion, alert deep link, map-pin deep link, keyboard navigation, and reduced motion.
- Budget amber/red states and corrective action.
- Accessibility and allergy warnings.
- Weather reshuffle and Undo.
- Booking readiness and private confirmation behavior.
- Safety-source and unavailable states.
- Remix review state.
- Expense entry and SettleUp recalculation.
- Desktop and 390-pixel mobile layouts without horizontal overflow.

### 18.4 DEV Self-Verification

The deterministic `DEV` harness is extended to render and verify:

- Account and credit state.
- Pricing and promotion state.
- Expandable stop cards.
- Alert banner and affected-stop focus.
- Budget readout.
- Accessibility and dietary status.
- Day map.
- Booking tracker.
- Weather reshuffle.
- Safety card.
- Remix action.
- Traveler expense and SettleUp summary.

The diagnostics panel remains a one-tap green/red smoke test and never calls paid providers.

## 19. Observability and Launch Gates

Structured, non-PII telemetry covers:

- Authentication success/failure category.
- Checkout creation and webhook outcome.
- Credit mutations and idempotency collisions.
- Promotion redemption outcome and cap utilization.
- Provider latency, status, token use, cache hits, and estimated cost.
- Validation failures and repair success.
- Revision and weather-reshuffle success.
- Alert, booking, Remix, and SettleUp feature usage.

Emails, magic links, confirmation references, expense notes, prompts, and itinerary content are excluded from logs and analytics.

Every release requires:

- All automated checks passing.
- Production build passing.
- No committed secrets.
- Desktop and mobile browser verification.
- Error and cost dashboards operational.
- Rollback path documented and tested.

Release 1 additionally requires successful Stripe sandbox purchases through card and eligible wallet flows, refund simulation, webhook replay testing, and promotion-cap concurrency testing. Public launch requires legal pages, support contact, tax monitoring, Turnstile, custom domain, and a completed live-mode low-value purchase followed by a verified refund.

## 20. Success Metrics

The first 60 days track:

- Planner-start to verified-account conversion.
- Verified-account to free-trip completion.
- Free-trip to first-purchase conversion.
- Package mix across 1, 3, and 10 trips.
- Successful itinerary delivery rate.
- Median generation time.
- AI and data cost per completed trip.
- Revision and rain-reshuffle usage.
- Promo redemption and subsequent paid conversion.
- Refund and dispute rate.
- Booking, Remix, and SettleUp adoption.

The primary launch targets are a successful itinerary delivery rate above 97%, direct AI/data cost below $0.75 per completed trip, zero duplicate credit grants, and zero private data in public share payloads or service-worker caches.

## 21. Explicit Non-Goals for Initial Launch

- PayPal for a US Stripe account.
- Subscriptions or recurring billing.
- Native iOS or Android applications.
- Turn-by-turn navigation or street-tile maps.
- Automatic booking or purchasing on a traveler's behalf.
- Storage of full booking documents or sensitive travel identity data.
- Guaranteed medical, accessibility, safety, weather, or venue information.
- Automatic foreign-exchange conversion for SettleUp.
- Advertising or behavioral-tracking integrations.
