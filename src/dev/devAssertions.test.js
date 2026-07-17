import { describe, expect, it, vi } from "vitest";
import { runDevAssertions } from "./devAssertions.js";

const fixture = (includeAlert = true) => {
  document.body.innerHTML = `
    <main data-testid="offscript-app">
      <section data-testid="itinerary-workspace">
        <article data-testid="itinerary-stop">
          <button class="stop-card-summary" aria-expanded="false" aria-controls="stop-one-details">Stop one</button>
        </article>
        <article data-testid="itinerary-stop" data-dev-alert-target="true">
          <button class="stop-card-summary" aria-expanded="false" aria-controls="stop-two-details">Stop two</button>
        </article>
        <div data-testid="compare-bar"></div>
        <div data-testid="phrasebook"></div>
        ${includeAlert ? '<div data-testid="trip-alert-banner"><button data-dev-action="view-affected-stop">View affected stop</button></div>' : ""}
      </section>
    </main>`;
  document.querySelectorAll(".stop-card-summary").forEach((button) => {
    button.addEventListener("click", () => {
      const expanded = button.getAttribute("aria-expanded") === "true";
      button.setAttribute("aria-expanded", String(!expanded));
      const panelId = button.getAttribute("aria-controls");
      document.getElementById(panelId)?.remove();
      if (!expanded) {
        document.querySelectorAll(".stop-card-summary").forEach((other) => {
          if (other === button) return;
          other.setAttribute("aria-expanded", "false");
          document.getElementById(other.getAttribute("aria-controls"))?.remove();
        });
        const panel = document.createElement("div");
        panel.id = panelId;
        panel.textContent = `${button.textContent} details`;
        button.closest("article").append(panel);
      }
    });
  });
  const workspace = document.querySelector('[data-testid="itinerary-workspace"]');
  const alertTarget = document.querySelector('[data-dev-alert-target="true"] .stop-card-summary');
  alertTarget.scrollIntoView = vi.fn(() => {
    workspace.scrollTop = 900;
    workspace.scrollLeft = 300;
  });
  document.querySelector('[data-dev-action="view-affected-stop"]')?.addEventListener("click", (event) => {
    const target = document.querySelector('[data-dev-alert-target="true"] .stop-card-summary');
    if (target.getAttribute("aria-expanded") !== "true") target.click();
    target.focus();
    if (event.currentTarget.dataset.devSuppressScroll !== "true") target.scrollIntoView();
  });
  return document;
};

describe("DEV assertions", () => {
  it("passes every static and behavioral contract for the complete fixture", async () => {
    const root = fixture();
    const first = root.querySelector(".stop-card-summary");
    const target = root.querySelector('[data-dev-alert-target="true"] .stop-card-summary');
    const clickSpy = vi.spyOn(first, "click");
    const alertTargetClickSpy = vi.spyOn(target, "click");

    expect((await runDevAssertions(root)).every((result) => result.passed)).toBe(
      true,
    );
    expect(clickSpy).toHaveBeenCalledTimes(2);
    expect(alertTargetClickSpy).toHaveBeenCalledTimes(2);
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(target).toHaveAttribute("aria-expanded", "false");
  });

  it("reports missing expandable stop controls", async () => {
    fixture();
    document.querySelectorAll(".stop-card-summary").forEach((node) => node.remove());
    const result = (await runDevAssertions(document)).find((item) => item.id === "stop-controls");
    expect(result).toMatchObject({ passed: false, label: "Stop card controls mounted" });
  });

  it("reports a missing alert banner", async () => {
    const result = (await runDevAssertions(fixture(false))).find(
      (item) => item.id === "alert-banner",
    );
    expect(result).toMatchObject({
      passed: false,
      label: "Alert banner mounted",
    });
  });

  it("fails when the card does not actually expand", async () => {
    const root = fixture();
    const first = root.querySelector(".stop-card-summary");
    first.replaceWith(first.cloneNode(true));

    const result = (await runDevAssertions(root)).find((item) => item.id === "stop-toggle-behavior");
    expect(result).toMatchObject({ passed: false, label: "Stop expands and restores" });
  });

  it("fails when alert navigation does not expand and focus the marked target", async () => {
    const root = fixture();
    const action = root.querySelector('[data-dev-action="view-affected-stop"]');
    action.replaceWith(action.cloneNode(true));

    const result = (await runDevAssertions(root)).find((item) => item.id === "alert-navigation-behavior");
    expect(result).toMatchObject({ passed: false, label: "Alert opens and focuses its stop" });
  });

  it("restores a previously expanded card after exercising DEV behavior", async () => {
    const root = fixture();
    const first = root.querySelector(".stop-card-summary");
    first.click();
    expect(first).toHaveAttribute("aria-expanded", "true");

    await runDevAssertions(root);

    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(root.querySelector('[data-dev-alert-target="true"] .stop-card-summary')).toHaveAttribute("aria-expanded", "false");
  });

  it("restores focus and leaves viewport containers unmoved while checking alert navigation", async () => {
    const root = fixture();
    const workspace = root.querySelector('[data-testid="itinerary-workspace"]');
    const first = root.querySelector(".stop-card-summary");
    const target = root.querySelector('[data-dev-alert-target="true"] .stop-card-summary');
    workspace.scrollTop = 37;
    workspace.scrollLeft = 11;
    first.focus();

    const results = await runDevAssertions(root);

    expect(results.find((item) => item.id === "alert-navigation-behavior")).toMatchObject({ passed: true });
    expect(document.activeElement).toBe(first);
    expect(workspace.scrollTop).toBe(37);
    expect(workspace.scrollLeft).toBe(11);
    expect(target.scrollIntoView).not.toHaveBeenCalled();
    expect(root.querySelector('[data-dev-action="view-affected-stop"]')).not.toHaveAttribute("data-dev-suppress-scroll");
  });

  it("restores diagnostic suppression, focus, expansion, and scroll state when alert navigation throws", async () => {
    const root = fixture();
    const workspace = root.querySelector('[data-testid="itinerary-workspace"]');
    const first = root.querySelector(".stop-card-summary");
    const target = root.querySelector('[data-dev-alert-target="true"] .stop-card-summary');
    const action = root.querySelector('[data-dev-action="view-affected-stop"]');
    workspace.scrollTop = 21;
    workspace.scrollLeft = 8;
    first.click();
    first.focus();
    action.click = vi.fn(() => {
      target.click();
      target.focus();
      throw new Error("diagnostic action failed");
    });

    const results = await runDevAssertions(root);

    expect(results.find((item) => item.id === "alert-navigation-behavior")).toMatchObject({ passed: false });
    expect(action).not.toHaveAttribute("data-dev-suppress-scroll");
    expect(document.activeElement).toBe(first);
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(target).toHaveAttribute("aria-expanded", "false");
    expect(workspace.scrollTop).toBe(21);
    expect(workspace.scrollLeft).toBe(8);
  });
});
