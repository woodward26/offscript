import { describe, expect, it, vi } from "vitest";
import {
  CHECKOUT_RECONCILIATION_DELAYS,
  clearCheckoutAttempt,
  loadCheckoutAttempt,
  reconcileCheckoutAttempt,
  saveCheckoutAttempt,
} from "./checkoutReconciliation.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: vi.fn((key) => values.get(key) ?? null),
    setItem: vi.fn((key, value) => values.set(key, value)),
    removeItem: vi.fn((key) => values.delete(key)),
  };
}

describe("checkout return reconciliation", () => {
  it("does not trust a forged success query without a matching local attempt", () => {
    const storage = memoryStorage();
    expect(loadCheckoutAttempt(storage, "user-1", 10_000)).toBeNull();
    storage.setItem("offscript:checkout-attempt", JSON.stringify({ baseline: 0, userId: "other-user", startedAt: 9_000 }));
    expect(loadCheckoutAttempt(storage, "user-1", 10_000)).toBeNull();
  });

  it("persists only a bounded account-bound reconciliation marker", () => {
    const storage = memoryStorage();
    saveCheckoutAttempt(storage, { baseline: 2, userId: "user-1", startedAt: 9_000 });
    expect(loadCheckoutAttempt(storage, "user-1", 10_000)).toEqual({ baseline: 2, userId: "user-1", startedAt: 9_000 });
    expect(loadCheckoutAttempt(storage, "user-1", 86_500_001)).toBeNull();
    clearCheckoutAttempt(storage);
    expect(loadCheckoutAttempt(storage, "user-1", 10_000)).toBeNull();
  });

  it("reports delayed without claiming success when all scheduled reads are unchanged", async () => {
    const wait = vi.fn().mockResolvedValue(undefined);
    const refresh = vi.fn().mockResolvedValue({ balance: { total: 2 } });
    const result = await reconcileCheckoutAttempt({
      attempt: { baseline: 2, userId: "user-1", startedAt: 1 },
      refresh,
      wait,
      isCurrent: () => true,
    });
    expect(result).toEqual({ status: "delayed" });
    expect(wait.mock.calls.map(([delay]) => delay)).toEqual(CHECKOUT_RECONCILIATION_DELAYS);
    expect(refresh).toHaveBeenCalledTimes(4);
  });

  it("recognizes an eventual increase on a later reconciliation pass", async () => {
    const refresh = vi.fn()
      .mockResolvedValueOnce({ balance: { total: 2 } })
      .mockResolvedValueOnce({ balance: { total: 5 } });
    const result = await reconcileCheckoutAttempt({
      attempt: { baseline: 2, userId: "user-1", startedAt: 1 },
      refresh,
      wait: vi.fn().mockResolvedValue(undefined),
      isCurrent: () => true,
    });
    expect(result).toMatchObject({ status: "ready", balance: 5 });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("stops before account reads when the session changes or view unmounts", async () => {
    let current = true;
    const refresh = vi.fn();
    const result = await reconcileCheckoutAttempt({
      attempt: { baseline: 0, userId: "user-1", startedAt: 1 },
      refresh,
      wait: async () => { current = false; },
      isCurrent: () => current,
    });
    expect(result).toEqual({ status: "interrupted" });
    expect(refresh).not.toHaveBeenCalled();
  });
});
