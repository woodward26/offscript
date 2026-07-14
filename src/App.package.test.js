import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const appSource = readFileSync("src/App.jsx", "utf8");

describe("deployable v30 package", () => {
  it.each([
    "function devMockTrip()",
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

  it("mounts actionable trip alerts in the itinerary workspace", () => {
    expect(appSource).toContain('import { TripAlertBanner }');
    expect(appSource).toContain("<TripAlertBanner");
    expect(appSource).toContain("data-stop-name={stop.name}");
    expect(appSource).toContain('setActiveCode("DEV")');
  });

  it("exposes stable DOM contracts to the DEV diagnostics panel", () => {
    expect(appSource).toContain('import { DevDiagnostics }');
    expect(appSource).toContain('data-testid="offscript-app"');
    expect(appSource).toContain('data-testid="itinerary-workspace"');
    expect(appSource).toContain('data-testid="itinerary-stop"');
    expect(appSource).toContain('data-testid="compare-bar"');
    expect(appSource).toContain('data-testid="phrasebook"');
    expect(appSource).toContain('data-testid="vote-control"');
    expect(appSource).toContain('<DevDiagnostics active={activeCode === "DEV"}');
  });

  it("allows itinerary stop cards to shrink inside mobile viewports", () => {
    expect(appSource).toContain(
      '<div className="flex-1 mb-4" style={{ minWidth: 0 }}>',
    );
    expect(appSource).toContain(
      '<div className="flex items-start justify-between gap-2 flex-wrap">',
    );
  });
});
