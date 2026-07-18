import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const appSource = readFileSync("src/App.jsx", "utf8");
const stopCardSource = readFileSync("src/features/itinerary/ExpandableStopCard.jsx", "utf8");

describe("deployable v30 package", () => {
  it.each([
    "function devMockTrip(now = Date.now())",
    "function compareSwap(i)",
    "function rainproofDay(i)",
    "function loadFromHistory(id)",
    "Say it like a local",
    "Live mode",
  ])("contains %s", (contract) => {
    expect(appSource).toContain(contract);
  });

  it("does not call a model vendor directly from the browser", () => {
    expect(appSource).not.toContain("https://api.anthropic.com");
    expect(appSource).not.toContain("https://api.deepseek.com");
  });

  it("gates every provider call behind an authenticated planning job", () => {
    expect(appSource).toContain('import { TurnstileWidget }');
    expect(appSource).toContain('import {\n  completePlanningJob,');
    expect(appSource).toContain('authorization: `Bearer ${requestContext.accessToken}`');
    expect(appSource).toContain('"x-planning-job": requestContext.jobId');
    expect(appSource).toContain('async function runRevisionJob(operation)');
    expect(appSource).toMatch(/startPlanningJob\([\s\S]*?\{ kind: "initial" \}/);
    expect(appSource).toMatch(/startPlanningJob\([\s\S]*?\{ kind: "revision", tripId \}/);
  });

  it("keeps preview association owner-explicit across account changes", () => {
    expect(appSource).toContain("matchingRevisionMetadata(tripId, account?.activeTrip)");
    expect(appSource).not.toContain("setTripId(activeTrip");
    expect(appSource).toContain("planningSessionIdentity(session)");
    expect(appSource).toContain("currentSessionRef.current");
    expect(appSource).toContain("clearTripAssociation()");
  });

  it("guards single-use tokens and concurrent planning starts synchronously", () => {
    expect(appSource).toContain("beginPlanningOperation(generationInFlightRef)");
    expect(appSource).toContain("beginPlanningOperation(revisionInFlightRef)");
    expect(appSource).toMatch(/const turnstileToken = generationTurnstileToken;[\s\S]*?setGenerationTurnstileToken\(""\);[\s\S]*?await startPlanningJob/);
    expect(appSource).toMatch(/const turnstileToken = revisionTurnstileToken;[\s\S]*?setRevisionTurnstileToken\(""\);[\s\S]*?await startPlanningJob/);
    expect(appSource).toContain("disabled={!canGo || generationInFlight}");
  });

  it("gates revision controls and gives released partial previews a planner retry", () => {
    expect(appSource).toContain("const hasRevisionAccess = revisionIsEligible({");
    expect(appSource).toContain("revisionDeadline,");
    expect(appSource).toContain("onRefreshDay={canRequestRevision ?");
    expect(appSource).toContain("onResearch={canRequestRevision");
    expect(appSource).toContain("partialPreview &&");
    expect(appSource).toContain("Return to planner and retry");
  });

  it("checks deadline eligibility before consuming a revision token", () => {
    expect(appSource).toMatch(/async function runRevisionJob[\s\S]*?revisionIsEligible\([\s\S]*?revisionTurnstileToken[\s\S]*?setRevisionTurnstileToken\(""\)/);
    expect(appSource).toContain("The revision window for this trip has ended.");
  });

  it("locks direct itinerary mutations during generation and revision work", () => {
    expect(appSource).toContain("const manualMutationLocked = generationInFlight || revisionInFlight");
    expect(appSource.match(/planningMutationIsLocked\(generationInFlightRef, revisionInFlightRef\)/g)?.length).toBeGreaterThanOrEqual(5);
    expect(appSource).toContain("manualMutationLocked={manualMutationLocked}");
    expect(appSource).toContain("onClick={returnToTripForm} disabled={manualMutationLocked}");
    expect(appSource).toContain("disabled={manualMutationLocked || !onMoveUp}");
    expect(appSource.match(/disabled=\{manualMutationLocked\}/g)?.length).toBeGreaterThanOrEqual(3);
    expect(appSource).toContain("setGenerationInFlight(false)");
    expect(appSource).toContain("setRevisionInFlight(false)");
  });

  it("opens authenticated Stripe pricing and reconciles a successful checkout", () => {
    expect(appSource).toContain('import { PricingPanel }');
    expect(appSource).toContain('import { authenticatedFetch }');
    expect(appSource).toContain("onBuyTrips={() => setPricingOpen(true)}");
    expect(appSource).toContain("account?.balance?.total === 0");
    expect(appSource).toContain('authenticatedFetch(fetchImpl, session, "/api/checkout/session"');
    expect(appSource).toContain("window.location.href = result.url");
    expect(appSource).toContain("reconcileCheckoutAttempt({");
    expect(appSource).toContain("saveCheckoutAttempt(sessionStorage");
    expect(appSource).toContain("const checkoutBaselineAccount = await refreshAccount(initiatingSession)");
    expect(appSource).toContain("baseline: checkoutBaseline");
    expect(appSource).toContain('checkoutState !== "success"');
    expect(appSource).toContain('params.delete("checkout")');
    expect(appSource).toContain("window.history.replaceState");
    expect(appSource).toContain("Check for credits again");
    expect(appSource).not.toContain("Payment received");
    expect(appSource).not.toContain("Payment is confirmed");
  });

  it("guards Checkout Session creation synchronously and rejects stale account responses", () => {
    expect(appSource).toContain("const checkoutInFlightRef = useRef(false)");
    expect(appSource).toContain("if (!session?.access_token || checkoutInFlightRef.current) return");
    expect(appSource).toContain("checkoutInFlightRef.current = true");
    expect(appSource).toContain("currentSessionRef.current?.access_token !== initiatingSession.access_token");
    expect(appSource).toContain("checkoutInFlightRef.current = false");
    expect(appSource).toContain("isTrustedStripeCheckoutUrl(result?.url)");
    expect(appSource).not.toContain("checkoutUrl.protocol");
  });

  it("mounts authenticated promotion redemption and admin controls", () => {
    expect(appSource).toContain('import { PromoRedeemer }');
    expect(appSource).toContain('import { AdminPromoPanel }');
    expect(appSource).toContain("<PromoRedeemer");
    expect(appSource).toContain("siteKey={turnstileSiteKey}");
    expect(appSource).toContain("onRedeemed={(_result, initiatingSession) => refreshAccount(initiatingSession)}");
    expect(appSource).toContain("<AdminPromoPanel session={session} account={account}");
  });

  it("checks the initiating identity before completion and publication", () => {
    expect(appSource.match(/planningSessionIsCurrent\(initiatingIdentity, currentSessionRef\.current\)/g)?.length).toBeGreaterThanOrEqual(4);
    expect(appSource).toContain("releasePlanningJob(fetch, initiatingSession");
    expect(appSource).toContain("Your account changed while planning");
  });

  it("mounts actionable trip alerts in the itinerary workspace", () => {
    expect(appSource).toContain('import { TripAlertBanner }');
    expect(appSource).toContain("<TripAlertBanner");
    expect(stopCardSource).toContain("data-stop-name={stopName}");
    expect(appSource).toContain('setActiveCode("DEV")');
  });

  it("exposes stable DOM contracts to the DEV diagnostics panel", () => {
    expect(appSource).toContain('import { DevDiagnostics }');
    expect(appSource).toContain('data-testid="offscript-app"');
    expect(appSource).toContain('data-testid="itinerary-workspace"');
    expect(stopCardSource).toContain('data-testid="itinerary-stop"');
    expect(appSource).toContain('data-testid="compare-bar"');
    expect(appSource).toContain('data-testid="phrasebook"');
    expect(stopCardSource).toContain('className="stop-card-summary"');
    expect(appSource).toContain('<DevDiagnostics active={devMode && activeCode === "DEV"}');
    expect(appSource).toContain('data-testid="account-state"');
    expect(appSource).toContain('data-testid="credit-balance"');
    expect(appSource).toContain('data-testid="pricing-panel"');
    expect(appSource).toContain('data-testid="promo-redeemer"');
    expect(appSource).toContain('data-testid="expandable-stop"');
    expect(appSource).toContain("if (devMode && activeCode !== \"DEV\") activateDevTrip()");
  });

  it("allows itinerary stop cards to shrink inside mobile viewports", () => {
    expect(appSource).toContain(
      '<div data-testid="expandable-stop" className="flex-1 mb-4" style={{ minWidth: 0 }}>',
    );
    expect(appSource).toContain(
      '<div className="flex items-start justify-between gap-2 flex-wrap">',
    );
  });

  it("controls one expanded stop per day and opens alerts without DOM searching", () => {
    expect(appSource).toContain("const [openStopByDay, setOpenStopByDay] = useState({})");
    expect(appSource).toContain("toggleOpenStop(current, dayIndex, stopIndex)");
    expect(appSource).toContain("const previousDays = previousDaysRef.current");
    expect(appSource).toContain("previousDaysRef.current = days");
    expect(appSource).toContain("reconcileOpenStops(current, previousDays, days)");
    expect(appSource.indexOf("previousDaysRef.current = days")).toBeLessThan(appSource.indexOf("setOpenStopByDay((current) => reconcileOpenStops(current, previousDays, days))"));
    expect(appSource).toContain("onViewStop={openAffectedStop}");
    expect(appSource).toContain("focusAndScrollStop(stopSummaryRefs.current.get");
    expect(appSource).not.toContain('document.querySelectorAll("[data-stop-name]")');
  });

  it("moves complete stop records and renders collision-safe stable identities", () => {
    expect(appSource).toContain("moveStopWithinDay(d, j, dir)");
    expect(appSource).toContain("stopDomId(s, day.stops, j, day, days, i)");
    expect(appSource).toContain("key={stopIdentity(s, day.stops, j)}");
  });

  it("keeps expandable stop cards accessible and motion-safe", () => {
    expect(stopCardSource).toContain("aria-expanded={expanded}");
    expect(stopCardSource).toContain("aria-controls={panelId}");
    expect(stopCardSource).toContain('role="region"');
    expect(appSource).toContain("@media (prefers-reduced-motion: reduce)");
    expect(appSource).toContain("min-height:72px");
  });
});
