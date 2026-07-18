import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DevDiagnostics } from "./DevDiagnostics.jsx";
import { AdminPromoPanel } from "../features/promotions/AdminPromoPanel.jsx";

const mountFixture = (includeAlert = true) => {
  document.head.innerHTML = '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">';
  document.body.innerHTML = `
    <main data-testid="offscript-app">
      <div data-testid="app-content"><section data-testid="itinerary-workspace">
        <article data-testid="itinerary-stop"><button class="stop-card-summary" aria-expanded="false" aria-controls="stop-one-details">Stop one</button></article>
        <article data-testid="itinerary-stop" data-dev-alert-target="true"><button class="stop-card-summary" aria-expanded="false" aria-controls="stop-two-details">Stop two</button></article>
        <div data-testid="compare-bar"></div>
        <div data-testid="phrasebook"></div>
        <div data-testid="account-state" data-account-id="dev-user" data-admin="true"></div>
        <div data-testid="credit-balance" data-total="4" data-free="1" data-paid="0" data-promotional="3"></div>
        <div data-testid="pricing-panel"><button aria-label="Buy 1 trip for $4.99"></button><button aria-label="Buy 3 trips for $11.99"></button><button aria-label="Buy 10 trips for $29.99"></button></div>
        <div id="admin-promo-host"></div>
        <div data-testid="promo-redeemer"></div>
        <div data-testid="expandable-stop"></div>
        ${includeAlert ? '<div data-testid="trip-alert-banner"><button data-dev-action="view-affected-stop">View affected stop</button></div>' : ""}
      </section></div>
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

const promotion = {
  code: "OS-DEMO-2031", active: true, usedCount: 7, limit: 25,
  weekKey: "2031-03-04", codeExpiresAt: "2031-03-11T12:00:00.000Z",
};

function renderPromotion(fetchImpl = async () => new Response(JSON.stringify(promotion), {
  status: 200, headers: { "content-type": "application/json" },
})) {
  return render(
    <AdminPromoPanel
      session={{ access_token: "dev-token", user: { id: "dev-user" } }}
      account={{ user: { id: "dev-user", isAdmin: true } }}
      fetchImpl={fetchImpl}
    />,
    { container: document.getElementById("admin-promo-host") },
  );
}

describe("DevDiagnostics", () => {
  it("renders nothing while DEV mode is inactive", () => {
    const { container } = render(<DevDiagnostics active={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("reports a green result for the complete DEV fixture", async () => {
    const host = mountFixture();
    renderPromotion();
    render(<DevDiagnostics active />, { container: host });
    expect(await screen.findByText("DEV checks passed")).toBeInTheDocument();
    expect(screen.getByTestId("dev-diagnostics")).toHaveAttribute(
      "data-status",
      "pass",
    );
  });

  it("rechecks when a late-mounted itinerary feature appears", async () => {
    const host = mountFixture(false);
    renderPromotion();
    render(<DevDiagnostics active />, { container: host });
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

  it("copies explicit failures in the report", async () => {
    const writes = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (value) => writes.push(value) },
    });
    const host = mountFixture(false);
    renderPromotion();
    render(<DevDiagnostics active />, { container: host });
    expect(await screen.findByText("DEV checks failed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy report" }));
    expect(writes[0]).toContain("FAIL Alert banner mounted");
  });

  it("runs again and copies a complete report", async () => {
    const writes = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (value) => writes.push(value) },
    });
    const host = mountFixture();
    renderPromotion();
    render(<DevDiagnostics active />, { container: host });
    expect(await screen.findByText("DEV checks passed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(await screen.findByText("DEV checks passed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy report" }));
    expect(writes).toHaveLength(1);
    expect(writes[0]).toContain("PASS Account state mounted");
    expect(writes[0]).not.toContain("undefined");
  });

  it("keeps promotion red until the real admin panel fetch succeeds", async () => {
    let resolveFetch;
    const fetchImpl = vi.fn(() => new Promise((resolve) => { resolveFetch = resolve; }));
    const promotionAssertions = vi.fn(async (root) => {
      const node = root.querySelector('[data-testid="admin-promo-state"]');
      const passed = node?.dataset.loadState === "success"
        && node?.dataset.code === promotion.code
        && node?.dataset.used === String(promotion.usedCount)
        && node?.dataset.limit === String(promotion.limit);
      return [{ id: "admin-promotion", label: "Admin promotion loaded", passed }];
    });
    const host = mountFixture();
    renderPromotion(fetchImpl);
    render(<DevDiagnostics active runAssertions={promotionAssertions} />, { container: host });
    expect(await screen.findByText("DEV checks failed")).toBeInTheDocument();
    await act(async () => resolveFetch(new Response(JSON.stringify(promotion), {
      status: 200, headers: { "content-type": "application/json" },
    })));
    expect(await screen.findByText("DEV checks passed")).toBeInTheDocument();
  });

  it("does not lose a fixture mutation that arrives during an async assertion run", async () => {
    const host = mountFixture();
    renderPromotion();
    let finishFirst;
    const runAssertions = vi.fn()
      .mockReturnValueOnce(new Promise((resolve) => { finishFirst = resolve; }))
      .mockResolvedValue([{ id: "ready", label: "Ready", passed: true }]);
    render(<DevDiagnostics active runAssertions={runAssertions} />, { container: host });
    await waitFor(() => expect(runAssertions).toHaveBeenCalledTimes(1));
    document.querySelector('[data-testid="itinerary-workspace"]').append(document.createElement("span"));
    await act(async () => finishFirst([{ id: "stale", label: "Stale", passed: false }]));
    await waitFor(() => expect(runAssertions).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("DEV checks passed")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(runAssertions).toHaveBeenCalledTimes(2);
  });

  it("reports copy failure when clipboard is missing", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    const host = mountFixture();
    renderPromotion();
    render(<DevDiagnostics active />, { container: host });
    await screen.findByText("DEV checks passed");
    fireEvent.click(screen.getByRole("button", { name: "Copy report" }));
    expect(await screen.findByRole("button", { name: "Copy failed" })).toBeInTheDocument();
  });

  it("reports copy failure when clipboard rejects", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    const host = mountFixture();
    const runAssertions = vi.fn().mockResolvedValue([{ id: "ready", label: "Ready", passed: true }]);
    render(<DevDiagnostics active runAssertions={runAssertions} />, { container: host });
    expect(await screen.findByText("DEV checks passed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy report" }));
    expect(await screen.findByRole("button", { name: "Copy failed" })).toBeInTheDocument();
  });

  it("replaces copy reset timers and does not update after unmount", async () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    const host = mountFixture();
    const runAssertions = vi.fn().mockResolvedValue([{ id: "ready", label: "Ready", passed: true }]);
    const view = render(<DevDiagnostics active runAssertions={runAssertions} />, { container: host });
    await act(async () => { await vi.runOnlyPendingTimersAsync(); });
    const copy = screen.getByRole("button", { name: "Copy report" });
    fireEvent.click(copy);
    await act(async () => Promise.resolve());
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    fireEvent.click(screen.getByRole("button", { name: "Copied" }));
    await act(async () => Promise.resolve());
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(screen.getByRole("button", { name: "Copy report" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy report" }));
    await act(async () => Promise.resolve());
    view.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    vi.useRealTimers();
  });

  it("ignores an older overlapping copy completion and owns only the latest timer", async () => {
    vi.useFakeTimers();
    let resolveFirst;
    let resolveSecond;
    const first = new Promise((resolve) => { resolveFirst = resolve; });
    const second = new Promise((resolve) => { resolveSecond = resolve; });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second) },
    });
    const host = mountFixture();
    const runAssertions = vi.fn().mockResolvedValue([{ id: "ready", label: "Ready", passed: true }]);
    render(<DevDiagnostics active runAssertions={runAssertions} />, { container: host });
    await act(async () => { await vi.runOnlyPendingTimersAsync(); });

    const copy = screen.getByRole("button", { name: "Copy report" });
    fireEvent.click(copy);
    fireEvent.click(copy);
    await act(async () => { resolveSecond(); await Promise.resolve(); });
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(1);

    await act(async () => { resolveFirst(); await Promise.resolve(); });
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_600); });
    expect(screen.getByRole("button", { name: "Copy report" })).toBeInTheDocument();
    vi.useRealTimers();
  });
});
