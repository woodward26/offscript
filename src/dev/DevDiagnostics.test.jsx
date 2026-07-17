import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DevDiagnostics } from "./DevDiagnostics.jsx";

const mountFixture = (includeAlert = true) => {
  document.body.innerHTML = `
    <main data-testid="offscript-app">
      <section data-testid="itinerary-workspace">
        <article data-testid="itinerary-stop"><button class="stop-card-summary" aria-expanded="false" aria-controls="stop-one-details">Stop one</button></article>
        <article data-testid="itinerary-stop" data-dev-alert-target="true"><button class="stop-card-summary" aria-expanded="false" aria-controls="stop-two-details">Stop two</button></article>
        <div data-testid="compare-bar"></div>
        <div data-testid="phrasebook"></div>
        ${includeAlert ? '<div data-testid="trip-alert-banner"><button data-dev-action="view-affected-stop">View affected stop</button></div>' : ""}
      </section>
      <div id="diagnostics-host"></div>
    </main>`;
  document.querySelectorAll(".stop-card-summary").forEach((button) => {
    button.addEventListener("click", () => {
      const expanded = button.getAttribute("aria-expanded") === "true";
      button.setAttribute("aria-expanded", String(!expanded));
      document.getElementById(button.getAttribute("aria-controls"))?.remove();
      if (!expanded) {
        const panel = document.createElement("div");
        panel.id = button.getAttribute("aria-controls");
        button.closest("article").append(panel);
      }
    });
  });
  document.querySelector('[data-dev-action="view-affected-stop"]')?.addEventListener("click", () => {
    const target = document.querySelector('[data-dev-alert-target="true"] .stop-card-summary');
    if (target.getAttribute("aria-expanded") !== "true") target.click();
    target.focus();
  });
  return document.getElementById("diagnostics-host");
};

describe("DevDiagnostics", () => {
  it("renders nothing while DEV mode is inactive", () => {
    const { container } = render(<DevDiagnostics active={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("reports a green result for the complete DEV fixture", async () => {
    render(<DevDiagnostics active />, { container: mountFixture() });
    expect(await screen.findByText("DEV checks passed")).toBeInTheDocument();
    expect(screen.getByTestId("dev-diagnostics")).toHaveAttribute(
      "data-status",
      "pass",
    );
  });

  it("rechecks when a late-mounted itinerary feature appears", async () => {
    render(<DevDiagnostics active />, { container: mountFixture(false) });
    expect(await screen.findByText("DEV checks failed")).toBeInTheDocument();

    const alert = document.createElement("div");
    alert.dataset.testid = "trip-alert-banner";
    alert.innerHTML = '<button data-dev-action="view-affected-stop">View affected stop</button>';
    alert.querySelector("button").addEventListener("click", () => {
      const target = document.querySelector('[data-dev-alert-target="true"] .stop-card-summary');
      if (target.getAttribute("aria-expanded") !== "true") target.click();
      target.focus();
    });
    document.querySelector('[data-testid="itinerary-workspace"]').append(alert);

    expect(await screen.findByText("DEV checks passed")).toBeInTheDocument();
  });
});
