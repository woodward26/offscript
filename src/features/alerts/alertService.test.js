import { describe, expect, it, vi } from "vitest";
import { alertDismissalKey, loadTripAlert } from "./alertService.js";

describe("alert service", () => {
  it("normalizes a valid alert", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          at: 123,
          changed: [{ name: "Club Test", note: "Lineup moved" }],
        }),
      ),
    );

    await expect(loadTripAlert("ABC234", fetchImpl)).resolves.toEqual({
      at: 123,
      changed: [{ name: "Club Test", note: "Lineup moved" }],
    });
    expect(fetchImpl).toHaveBeenCalledWith("/api/alert/ABC234");
  });

  it("preserves valid stop context for duplicate-name navigation", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        at: 123,
        changed: [{ name: "Market", note: "Hours moved", dayIndex: 1, stopIndex: 2, date: "Saturday" }],
      })),
    );

    await expect(loadTripAlert("ABC234", fetchImpl)).resolves.toEqual({
      at: 123,
      changed: [{ name: "Market", note: "Hours moved", dayIndex: 1, stopIndex: 2, date: "Saturday" }],
    });
  });

  it.each([
    null,
    {},
    { at: "now", changed: [] },
    { at: 1, changed: [{ note: "missing name" }] },
  ])("returns null for malformed payload %j", async (payload) => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(payload)));
    await expect(loadTripAlert("ABC234", fetchImpl)).resolves.toBeNull();
  });

  it("returns null when the network fails", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(loadTripAlert("ABC234", fetchImpl)).resolves.toBeNull();
  });

  it("keys dismissal by normalized trip and alert timestamp", () => {
    expect(alertDismissalKey("abc-234", 123)).toBe(
      "offscript:alert-dismissed:ABC234:123",
    );
  });
});
