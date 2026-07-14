# OffScript Next-Generation Product Design

**Date:** 2026-07-13
**Status:** Approved design, awaiting written-spec review

## Objective

Turn the existing OffScript prototype into a polished, launch-ready consumer trip-planning PWA without removing any capability from the attached v30 artifact. The new product must feel recognizably OffScript, reduce planning friction, behave reliably across weak-network and partial-failure conditions, and establish safe foundations for continued iteration.

This release does not add accounts, payments, or a new database. Cloudflare Pages, Functions, and KV remain the platform foundation. DeepSeek becomes the primary itinerary-planning model behind a server-side provider adapter.

## Product Principles

1. Preserve the current product's depth while making that depth easier to navigate.
2. Reveal complexity progressively instead of placing every control in one long form.
3. Never discard useful itinerary data because one research or enrichment request failed.
4. Make freshness, offline availability, and shared-trip state understandable to nontechnical travelers.
5. Keep future changes safe through deterministic DEV diagnostics and automated tests.

## Visual Direction

The approved visual direction preserves the v30 artifact's identity:

- Deep plum background (`#120E1E`) with dark violet glass panels.
- Coral-to-violet gradients for primary actions and brand emphasis.
- Amber for time-sensitive information, reservations, and useful warnings.
- Bold geometric display typography paired with a highly readable interface face.
- Soft aurora lighting, restrained glass effects, and short rise transitions.
- Rounded controls and cards with stronger hierarchy, consistent focus states, and reduced-motion support.

The visual update is an evolution, not a replacement. OffScript should remain immediately recognizable to anyone who used the artifact.

## Experience Architecture

### 1. Discover and Resume

The home view combines a concise product promise with three immediate paths:

- Plan a new trip.
- Open a shared trip code or URL.
- Resume a recent locally saved trip.

The page communicates live research, group collaboration, and offline availability without forcing users through a marketing site before they can plan.

### 2. Four-Step Trip Builder

The long v30 form becomes a guided builder with progress, back/continue controls, local draft persistence, and a compact trip summary.

The builder starts with two paths:

- **Quick Plan:** destination, dates, group size, and three to five interests. OffScript applies visible defaults for budget, transport, pacing, and other optional preferences, then proceeds directly to review. Users can open “Fine-tune my trip” before generation to access every detailed artifact field.
- **Fine-tune:** the complete four-step flow below.

Quick Plan never hides what was inferred. The review step labels defaults clearly and provides a direct edit action for each one.

#### Step 1: Destination and dates

- Destination or “pick a city for me.”
- Hotel or neighborhood anchor.
- Arrival and departure dates.
- Optional arrival and departure times.
- Validation for missing dates, reversed dates, unsupported length, and unavailable date ranges.

#### Step 2: Group

- Guys, girls, and kids counts, preserving the artifact's current wording and data contract.
- All adult age ranges from the artifact.
- A group must contain at least one traveler.

#### Step 3: Trip style

Every v30 artifact choice remains available, organized into scannable groups with search and an “all interests” view:

- Explore: sightseeing and landmarks, self-guided walking tours, hidden local gems, museums and galleries, historical and cultural tours.
- Outdoors and wellness: adventure and outdoors, parks and nature walks, wellness/spa/relaxation, pool and beach clubs.
- Food: fine dining, street food and markets, food crawl, brunch, cafes and coffee shops.
- Nightlife: nightclubs, bar hopping, rooftops, cocktail bars, speakeasies.
- Entertainment: live music and concerts, live sports and events, theater and performing arts, theme parks and attractions, shopping and boutiques.
- Family Friendly Events and Other remain explicit options.

Conditional follow-ups preserve all artifact behavior:

- Music preferences for clubs and live music.
- Bar styles for bar hopping.
- Dietary requirements for food-oriented selections.
- Free-text custom interests when Other is selected.

#### Step 4: Preferences and review

- Budget.
- Getting-around preference.
- Additional notes.
- Full summary with edit links to earlier steps.
- Estimated research time and clear explanation of live-data behavior.

### 3. Generation Journey

Generation uses the current architecture-then-enrich workflow, but exposes meaningful progress rather than a generic spinner:

- City/date research.
- Day architecture.
- Live venue and event verification.
- Transit, reservation, and alternative enrichment.
- Final quality checks.

Completed days render as soon as they are usable. If a later request fails, completed days remain visible and the affected day offers a targeted retry. Users can leave and return without losing the draft or completed trip.

### 4. Itinerary Workspace

The results view becomes a responsive workspace:

- Desktop: compact day navigation beside the active itinerary.
- Mobile: sticky horizontal day switcher and thumb-reachable primary actions.
- Persistent trip summary with city, dates, group, budget, and freshness state.
- Stop cards with time, neighborhood, fit rationale, insider tip, buzz signal, transit, cost, reservation status, website/social links, and alternatives.
- Day-level summaries for pacing, estimated spend, transit, route, weather, and local phrases.
- A confidence panel that distinguishes verified details, recently researched recommendations, and uncertain information that should be checked before departure.

All v30 artifact features remain available:

- Live mode and “up next” navigation.
- Trip-wide natural-language tweaks and presets.
- Refresh a day using current research.
- Compare refreshed and previous versions, then explicitly keep one.
- Swap a stop for an alternative and undo the swap.
- Move stops and repair timing/transit after manual edits.
- Research user-added stops.
- Rainproof a day.
- Reflow the remainder of the current day when the group is late, tired, facing weather, or encounters a closure. Reflow preserves user-marked must-do stops and completed stops while adjusting timing, routing, and replaceable recommendations.
- Group votes, claims, and rebuild-around-favorites.
- Actual spend logging.
- Taste memory from accepted and rejected alternatives.
- Recent trip history.
- Calendar export, print, day-image export, booking links, packing guidance, and maps/routes.
- Share links, trip codes, text fallback, and offline shared-trip access.

Secondary actions live in clear overflow or contextual menus so the interface stays calm without removing capability.

### 5. Smart Plan B

Every completed day receives a compact set of fallback recommendations derived during enrichment:

- Indoor alternative.
- Low-energy alternative.
- Budget-friendly alternative.
- Late-night alternative when relevant.
- Kid-friendly alternative when children are in the group.

Plan B entries include the same minimum trustworthy fields as normal stops: name, neighborhood, reason for fit, current-status signal, and map/search link. They are stored with the trip and cached offline. Selecting a fallback can replace a future stop or trigger Live Day Reflow; it never silently changes the itinerary.

### 6. Trip Ready Center

Every generated or shared itinerary includes a compact readiness view that converts trip details into an actionable checklist. The checklist is derived locally from itinerary data and remains useful without an account.

It tracks:

- Reservations and tickets that need action, including the artifact's booking lead-time hints.
- Group decisions that are still unresolved, such as tied votes or unclaimed stops.
- Weekly change alerts that have not been reviewed.
- Weather-sensitive days that may need rainproofing.
- Calendar export status.
- Offline availability for the current device.
- Packing guidance generated from weather and selected activities.

Items link directly to the relevant day, stop, or action. Travelers can mark informational items complete; completion state is stored locally and keyed by trip identity. New alerts or itinerary changes automatically reopen affected items. A simple readiness score shows “Planning,” “Almost ready,” or “Ready to go” based on unresolved critical actions, but never blocks access to the itinerary.

## Weekly Change Alerts

The existing cron worker and `/api/alert/:code` endpoint become a visible product feature.

For shared trips with a code, the app fetches the alert after trip load and during manual refresh. A dismissible banner shows:

- The affected venue or event.
- A short description of the change.
- “View stop” when the venue still exists in the itinerary.
- “Refresh affected day” to research a replacement.
- The time of the last check.

Dismissal is stored per alert timestamp so a new change can appear later. Missing, expired, or malformed alerts fail silently without blocking the itinerary.

## Recommendation Confidence

OffScript exposes trust signals without overwhelming the itinerary:

- “Checked today” for recommendations researched during the current generation or refresh.
- Last-check timestamp for weekly rechecks and shared trips.
- Verified website, reservation, event-date, or menu signals when the research response provides them.
- A visible “double-check” state for hours, pricing, weather, or details that are estimated, old, or not independently verified.
- Source-category summary, such as official site, event listing, local publication, or community discussion, without reproducing copyrighted source content.

Confidence is derived from structured research evidence and age, not invented by the UI. Missing evidence produces an honest uncertainty state rather than a positive badge.

## Offline and Service-Worker Design

The service worker uses explicit versioned caches and request strategies:

- App shell and build assets: precached on install, updated safely on activation.
- Same-origin static assets: stale-while-revalidate.
- Shared trips: network-first with cached fallback.
- Alerts: network-first with a short timeout and cached fallback.
- AI generation, vote writes, claim writes, and other mutations: network only and never cached.
- Navigation: app-shell fallback when offline.
- Old cache generations: deleted during activation.

The UI exposes online/offline state and whether the current trip is available offline. An offline viewer can still navigate saved days, open cached trip details, use maps links when the device permits, and export local data. Network-only actions remain disabled with a specific explanation.

## Package and Module Architecture

The attached v30 source becomes the canonical functional baseline. The older `src/App.jsx` is not extended independently.

The single large component is separated into focused modules:

- `App`: application state machine and routing between discover, builder, generation, and itinerary.
- `TripBuilder`: four-step form, validation, and persisted draft.
- `GenerationJourney`: progress, partial results, retry, and cancellation-safe updates.
- `ItineraryWorkspace`: trip header, day navigation, actions, and active-day rendering.
- `DayPlan` and `StopCard`: day/stop presentation and contextual operations.
- `TripAlertBanner`: weekly-change alert state and recovery actions.
- `DevDiagnostics`: deterministic mock load and assertions.
- `services`: AI, trips, votes, claims, alerts, storage, and sharing interfaces.
- `domain`: date, itinerary, spend, route, calendar, and response-validation helpers.
- `styles`: design tokens, global behavior, and component styles.

UI components receive domain data and callbacks rather than calling APIs directly. Services normalize errors and response shapes. Domain helpers stay framework-independent and testable.

## AI Provider and Cost Architecture

DeepSeek is the production planning provider. The browser never calls DeepSeek directly and never receives the API key.

- Default model: `deepseek-v4-flash` with thinking disabled for normal generation, Quick Plan, tweaks, Plan B, Live Day Reflow, and day refreshes.
- Escalation model: `deepseek-v4-pro` only after Flash returns empty, truncated, or schema-invalid output that cannot be repaired locally.
- Do not use the retiring `deepseek-chat` or `deepseek-reasoner` aliases.
- Use DeepSeek JSON Output with `response_format: { "type": "json_object" }`, an explicit JSON instruction, a complete shape example, and a conservative output-token cap.
- Validate every response against OffScript's runtime schema. JSON syntax alone is insufficient.
- Retry bounded transient failures with jitter; do not retry authentication, insufficient-balance, or invalid-request failures unchanged.
- Track token usage, cache-hit tokens, validation failures, latency, and Flash-to-Pro escalation without logging private prompt contents.

The AI gateway exposes an OffScript-owned request and response contract so another provider can be configured without modifying UI or domain modules. The gateway keeps stable prompt/schema prefixes first to benefit from DeepSeek's automatic prefix caching.

Live data retrieval remains separate from planning. Search, places, official-site, weather, and transit adapters return structured evidence containing source URL, retrieval time, provider, field, and value. DeepSeek ranks and assembles that evidence but is never treated as the source of truth for opening hours, closures, prices, event dates, weather, transit, or reservation availability.

During migration, the existing Anthropic-hosted search may remain isolated behind the retrieval interface while a dedicated retrieval provider is validated. The final production architecture uses DeepSeek for all generative planning and non-model retrieval services for current facts.

Prompt privacy requirements:

- Send only destination, dates, non-identifying group composition, preferences, and planning constraints.
- Do not send names, emails, exact home addresses, booking confirmations, passport data, medical details, or identifying information about children.
- Use a random or server-derived pseudonymous `user_id`, never a personal identifier.
- Disclose DeepSeek as the AI provider, cross-border processing, and AI-generated travel content before public launch.

## API and Data Reliability

- Replace client-side vendor calls with a server-only AI gateway using `DEEPSEEK_API_KEY`.
- Keep the legacy `/api/anthropic` route only as a temporary compatibility shim that delegates to the shared gateway or retrieval adapter; new client code uses `/api/ai`.
- Validate required environment bindings and return safe configuration errors rather than throwing.
- Pin allowed model IDs server-side, validate AI request fields, cap tokens, normalize DeepSeek completion reasons, and reject attempts to override the upstream URL or credentials.
- Handle empty JSON, `finish_reason: "length"`, `content_filter`, `insufficient_system_resource`, 429, 500, and 503 responses explicitly.
- Validate shared trip schemas on read and write, not only JSON syntax and body size.
- Preserve backward compatibility with existing v20 and v30 shared-trip payloads through safe defaults.
- Keep trip codes write-once and sanitized.
- Keep vote/claim identifiers stable by normalized venue key.
- Treat storage and Web Share APIs as optional browser capabilities with clipboard/text fallbacks.

## Error and Recovery Behavior

- Builder validation identifies the exact field and keeps all entered data.
- A failed city-selection request returns the user to the relevant builder step.
- Partial generation keeps every completed day and retries only the failed unit.
- Corrupt shared data shows a recoverable “trip cannot be opened” state without crashing the app.
- Offline network-only actions explain what will work after reconnecting.
- Storage quota or private-mode failures disable persistence without disabling planning.
- Repeated AI failures expose a retry and a return-to-builder path.
- Stale asynchronous responses cannot overwrite a newer refresh, tweak, or trip.

## DEV Diagnostics and Testing

Entering trip code `DEV` loads a deterministic local itinerary and makes no external API calls. The fixture exercises:

- Reservations and non-USD transit costs.
- Alternative swaps and undo.
- Compare-version state.
- Phrasebook content.
- Weekly alert banner.
- Rain handling.
- Voting and claims.
- Live-mode spend controls.
- Walking route and day export controls.

A DEV-only diagnostics panel runs after render and reports green/red results for critical contracts:

- Application mounted.
- Itinerary day and stop cards mounted.
- Compare bar mounted.
- Phrasebook mounted.
- Alert banner mounted.
- Voting controls mounted.
- Expected mock stop count rendered.
- No unexpected runtime error captured.

Each assertion has a stable `data-testid` contract and a concise failure message. The panel includes “Run again” and “Copy report.” DEV diagnostics are excluded from ordinary production interaction and only activate for the explicit `DEV` code.

Automated tests cover:

- Date ranges, arrival/departure trimming, and time parsing.
- Spend and currency calculations.
- Packing and weather decisions.
- Shared-trip schema compatibility and invalid payloads.
- Service-worker routing and cache-version behavior.
- Builder validation and conditional questions.
- Quick Plan defaults, transparent review, and transition into Fine-tune.
- Alert loading/dismissal and malformed alerts.
- DEV fixture/assertion contracts.
- Trip Ready derivation, completion persistence, and reopening after itinerary changes.
- Live Day Reflow preservation of completed and must-do stops.
- Smart Plan B presence, offline serialization, and explicit replacement behavior.
- Recommendation-confidence derivation from evidence and age.

Release verification requires a clean production build plus desktop and mobile smoke tests of the builder and DEV itinerary.

## Accessibility and Performance

- Every control is keyboard accessible with visible focus.
- Step changes announce their title and validation state.
- Buttons have text or accessible names; color is never the only state indicator.
- Reduced-motion preferences disable decorative movement.
- Touch targets are at least 44 pixels on mobile.
- Content remains readable at 200% zoom.
- Heavy views and optional export logic are loaded only when needed.
- External fonts have resilient fallbacks; the app remains usable when font requests fail.

## Success Criteria

The iteration is complete when:

1. Every input and user-facing capability from the attached v30 artifact is present.
2. A new user can create a trip through the four-step builder on desktop and mobile.
3. Shared v20/v30 trips open without schema crashes.
4. Weekly change alerts render and lead to an affected stop or day refresh.
5. A previously loaded trip opens offline and network-only actions communicate their limitation.
6. Code `DEV` shows a deterministic fixture and all required assertions pass green.
7. All generative planning runs through the server-side DeepSeek gateway using `deepseek-v4-flash` by default and `deepseek-v4-pro` only for validated escalation.
8. Automated tests and the production build pass.
9. Trip Ready correctly surfaces reservations, unresolved alerts, weather risks, offline state, and group decisions, with links to the relevant action.
10. Quick Plan produces a reviewable valid trip draft while keeping every inferred preference visible and editable.
11. Live Day Reflow preserves completed and must-do stops while rebuilding only the remaining schedule.
12. Every eligible day includes useful cached Plan B options and selecting one never changes the itinerary without confirmation.
13. Recommendation-confidence indicators accurately reflect evidence recency and fall back to an uncertainty state when evidence is missing.
14. No DeepSeek credential, reasoning content, or private prompt payload appears in browser code, logs, analytics, or shared-trip data.

## Deferred Work

- User accounts and cloud trip libraries.
- Payments, credits, and subscriptions.
- Durable Objects for atomic high-scale voting.
- Full analytics and experimentation infrastructure.
- Native mobile applications.
- Supplier booking integrations beyond outbound links.
