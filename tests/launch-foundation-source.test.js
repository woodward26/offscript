import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const appSource = readFileSync("src/App.jsx", "utf8");
const mainSource = readFileSync("src/main.jsx", "utf8");
const htmlSource = readFileSync("index.html", "utf8");

describe("paid launch DEV diagnostics source contracts", () => {
  it.each(['import { useAuth }', 'import { PricingPanel }', 'import { PromoRedeemer }', 'import { ExpandableStopCard }'])(
    "integrates %s", (contract) => expect(appSource).toContain(contract),
  );
  it("links the installable Apple icon", () => {
    expect(htmlSource).toMatch(/<link rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon\.png" \/>/);
  });
  it("selects isolated DEV dependencies only through exact query activation", () => {
    expect(mainSource).toContain("isDevDiagnosticsUrl(window.location.href)");
    expect(mainSource).toContain("createDevAuthClient()");
    expect(mainSource).toContain("createDevFetch(");
    expect(mainSource).toContain("<OffScript devMode={devMode}");
    expect(appSource).toContain('const turnstileSiteKey = devMode ? "" : planningTurnstileSiteKey()');
    expect(appSource).toContain("<AdminPromoPanel session={session} account={account} fetchImpl={fetchImpl}");
    expect(appSource).toContain("fetchImpl={fetchImpl}");
    expect(appSource).toContain('if (!devMode) {');
  });
  it("exposes every paid launch diagnostic without embedding credentials", () => {
    for (const id of ["account-state", "credit-balance", "pricing-panel", "promo-redeemer", "expandable-stop"]) expect(appSource).toContain(`data-testid="${id}"`);
    expect(`${appSource}\n${mainSource}`).not.toMatch(/sk_live_|sk_test_|service_role/);
  });
});
