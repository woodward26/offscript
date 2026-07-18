import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminPromoPanel, formatTimeRemaining } from "./AdminPromoPanel.jsx";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const session = { access_token: "admin-token", user: { id: "admin-1" } };
const account = { user: { id: "admin-1", isAdmin: true } };
const state = {
  weekKey: "2026-07-20", code: "OS-ABCD-2345", revision: 2, active: true,
  usedCount: 7, limit: 25, codeExpiresAt: "2026-07-27T04:00:00.000Z",
};

function response(value) {
  return new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
}

describe("AdminPromoPanel", () => {
  it.each([
    ["2026-07-27T03:59:01.000Z", "2026-07-27T04:00:00.000Z", "less than a minute"],
    ["2026-07-27T03:58:59.000Z", "2026-07-27T04:00:00.000Z", "2 minutes"],
    ["2026-07-27T02:59:00.000Z", "2026-07-27T04:00:00.000Z", "1 hour, 1 minute"],
    ["2026-07-25T01:00:00.000Z", "2026-07-27T04:00:00.000Z", "2 days, 3 hours"],
    ["2026-07-27T04:00:00.000Z", "2026-07-27T04:00:00.000Z", "now"],
  ])("formats a stable human reset boundary from %s", (current, expires, expected) => {
    expect(formatTimeRemaining(expires, new Date(current).getTime())).toBe(expected);
  });

  it("updates the reset countdown on the next minute boundary", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-27T02:58:30.000Z"));
    const fetchImpl = vi.fn().mockResolvedValue(response(state));
    render(<AdminPromoPanel session={session} account={account} fetchImpl={fetchImpl} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText("OS-ABCD-2345")).toBeInTheDocument();
    expect(screen.getByText("Resets in 1 hour, 2 minutes")).toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(30_000);

    expect(screen.getByText("Resets in 1 hour, 1 minute")).toBeInTheDocument();
  });

  it("renders nothing for non-admin accounts", () => {
    const fetchImpl = vi.fn();
    const { container } = render(<AdminPromoPanel session={session} account={{ user: { isAdmin: false } }} fetchImpl={fetchImpl} />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("loads the protected current code and reports capacity", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(state));
    render(<AdminPromoPanel session={session} account={account} fetchImpl={fetchImpl} />);
    expect(await screen.findByText("OS-ABCD-2345")).toBeInTheDocument();
    expect(screen.getByText("7 / 25 accounts")).toBeInTheDocument();
    expect(fetchImpl).toHaveBeenCalledWith("/api/admin/promotions/current", expect.objectContaining({
      headers: expect.any(Headers),
    }));
    expect(screen.getByTestId("admin-promo-state")).toHaveAttribute("data-load-state", "success");
    expect(screen.getByTestId("admin-promo-state")).toHaveAttribute("data-code", "OS-ABCD-2345");
    expect(screen.getByTestId("admin-promo-state")).toHaveAttribute("data-used", "7");
    expect(screen.getByTestId("admin-promo-state")).toHaveAttribute("data-limit", "25");
  });

  it("does not expose successful diagnostic state while loading or after a load error", async () => {
    let rejectLoad;
    const pending = new Promise((_resolve, reject) => { rejectLoad = reject; });
    const fetchImpl = vi.fn().mockReturnValue(pending);
    render(<AdminPromoPanel session={session} account={account} fetchImpl={fetchImpl} />);
    expect(screen.getByTestId("admin-promo-state")).toHaveAttribute("data-load-state", "loading");
    expect(screen.getByTestId("admin-promo-state")).not.toHaveAttribute("data-code");
    rejectLoad(new Error("offline"));
    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
    expect(screen.getByTestId("admin-promo-state")).toHaveAttribute("data-load-state", "error");
    expect(screen.getByTestId("admin-promo-state")).not.toHaveAttribute("data-code");
  });

  it("copies the current code and toggles availability", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response(state))
      .mockResolvedValueOnce(response({ ...state, active: false }));
    render(<AdminPromoPanel session={session} account={account} fetchImpl={fetchImpl} />);
    await screen.findByText("OS-ABCD-2345");
    fireEvent.click(screen.getByRole("button", { name: "Copy current code" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("OS-ABCD-2345"));
    fireEvent.click(screen.getByRole("button", { name: "Disable this week's code" }));
    await waitFor(() => expect(fetchImpl).toHaveBeenLastCalledWith(
      "/api/admin/promotions/disable",
      expect.objectContaining({ body: JSON.stringify({ active: false }) }),
    ));
    expect(await screen.findByText("Code paused")).toBeInTheDocument();
  });

  it("requires confirmation before emergency rotation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const fetchImpl = vi.fn().mockResolvedValue(response(state));
    render(<AdminPromoPanel session={session} account={account} fetchImpl={fetchImpl} />);
    await screen.findByText("OS-ABCD-2345");
    fireEvent.click(screen.getByRole("button", { name: "Emergency rotate code" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("ignores an old account mutation and lets the new admin continue", async () => {
    let resolveOldMutation;
    const oldMutation = new Promise((resolve) => { resolveOldMutation = resolve; });
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response(state))
      .mockReturnValueOnce(oldMutation)
      .mockResolvedValueOnce(response(state))
      .mockResolvedValueOnce(response({ ...state, active: false }));
    const { rerender } = render(<AdminPromoPanel session={session} account={account} fetchImpl={fetchImpl} />);
    await screen.findByText("OS-ABCD-2345");
    fireEvent.click(screen.getByRole("button", { name: "Disable this week's code" }));

    const nextSession = { access_token: "next-admin-token", user: { id: "admin-2" } };
    const nextAccount = { user: { id: "admin-2", isAdmin: true } };
    rerender(<AdminPromoPanel session={nextSession} account={nextAccount} fetchImpl={fetchImpl} />);
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(3));
    resolveOldMutation(response({ ...state, code: "OS-OLDX-2345", active: false }));
    await Promise.resolve();
    expect(screen.queryByText("OS-OLDX-2345")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Disable this week's code" }));
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(4));
  });

  it("uses accessible live states, focus rings, and 44px controls", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(state));
    render(<AdminPromoPanel session={session} account={account} fetchImpl={fetchImpl} />);
    await screen.findByText("OS-ABCD-2345");
    expect(screen.getByRole("status")).toBeInTheDocument();
    const styles = document.querySelector("style").textContent;
    expect(styles).toContain("min-height:44px");
    expect(styles).toContain(":focus-visible");
    expect(styles).toContain("@media(max-width:520px)");
  });
});
