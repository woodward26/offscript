import { describe, expect, it } from "vitest";
import { runDevAssertions } from "./devAssertions.js";

const fixture = (includeAlert = true) => {
  document.body.innerHTML = `
    <main data-testid="offscript-app">
      <section data-testid="itinerary-workspace">
        <article data-testid="itinerary-stop"><button class="stop-card-summary" aria-expanded="false">Stop one</button></article>
        <article data-testid="itinerary-stop"><button class="stop-card-summary" aria-expanded="false">Stop two</button></article>
        <div data-testid="compare-bar"></div>
        <div data-testid="phrasebook"></div>
        ${includeAlert ? '<div data-testid="trip-alert-banner"></div>' : ""}
      </section>
    </main>`;
  return document;
};

describe("DEV assertions", () => {
  it("passes every contract for the complete fixture", () => {
    expect(runDevAssertions(fixture()).every((result) => result.passed)).toBe(
      true,
    );
  });

  it("reports missing expandable stop controls", () => {
    fixture();
    document.querySelectorAll(".stop-card-summary").forEach((node) => node.remove());
    const result = runDevAssertions(document).find((item) => item.id === "stop-controls");
    expect(result).toMatchObject({ passed: false, label: "Stop card controls mounted" });
  });

  it("reports a missing alert banner", () => {
    const result = runDevAssertions(fixture(false)).find(
      (item) => item.id === "alert-banner",
    );
    expect(result).toMatchObject({
      passed: false,
      label: "Alert banner mounted",
    });
  });
});
