export const CHECKOUT_RECONCILIATION_DELAYS = Object.freeze([1000, 2000, 3000, 5000]);
const checkoutAttemptKey = "offscript:checkout-attempt";
const maxAttemptAgeMs = 24 * 60 * 60 * 1000;

function validAttempt(value) {
  return value
    && Number.isInteger(value.baseline)
    && value.baseline >= 0
    && typeof value.userId === "string"
    && value.userId.length > 0
    && Number.isFinite(value.startedAt)
    && value.startedAt > 0;
}

export function saveCheckoutAttempt(storage, attempt) {
  if (!validAttempt(attempt)) throw new Error("INVALID_CHECKOUT_ATTEMPT");
  storage.setItem(checkoutAttemptKey, JSON.stringify({
    baseline: attempt.baseline,
    userId: attempt.userId,
    startedAt: attempt.startedAt,
  }));
}

export function loadCheckoutAttempt(storage, userId, now = Date.now()) {
  try {
    const attempt = JSON.parse(storage.getItem(checkoutAttemptKey) || "null");
    if (!validAttempt(attempt) || attempt.userId !== userId) return null;
    if (now < attempt.startedAt || now - attempt.startedAt > maxAttemptAgeMs) return null;
    return attempt;
  } catch {
    return null;
  }
}

export function clearCheckoutAttempt(storage) {
  try { storage.removeItem(checkoutAttemptKey); } catch {}
}

export async function reconcileCheckoutAttempt({
  attempt,
  refresh,
  wait,
  isCurrent,
  delays = CHECKOUT_RECONCILIATION_DELAYS,
}) {
  if (!validAttempt(attempt)) return { status: "unverified" };
  for (const delay of delays) {
    await wait(delay);
    if (!isCurrent()) return { status: "interrupted" };
    try {
      const account = await refresh();
      if (!isCurrent()) return { status: "interrupted" };
      const balance = Number(account?.balance?.total);
      if (Number.isInteger(balance) && balance > attempt.baseline) {
        return { status: "ready", balance, account };
      }
    } catch {
      if (!isCurrent()) return { status: "interrupted" };
    }
  }
  return { status: "delayed" };
}
