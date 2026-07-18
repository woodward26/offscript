import { requireUser } from "../../_shared/auth.js";
import { apiError, json, readJson } from "../../_shared/http.js";
import { launchGateError } from "../../_shared/launch.js";
import {
  derivePromoCode,
  easternWeekKey,
  hashPromotionIp,
  isPromoCode,
  normalizePromoCode,
  requirePromotionSecrets,
  safeCodeEqual,
  trustedClientIp,
} from "../../_shared/promotions.js";
import { createAdminClient } from "../../_shared/supabase.js";
import { verifyTurnstile } from "../../_shared/turnstile.js";

const safeErrors = new Map([
  ["AUTH_REQUIRED", { status: 401, message: "Sign in to continue." }],
  ["AUTH_INVALID", { status: 401, message: "Your sign-in link has expired. Sign in again." }],
  ["HUMAN_CHECK_REQUIRED", { status: 403, message: "Complete the human check and try again." }],
  ["HUMAN_CHECK_FAILED", { status: 403, message: "Human check failed. Refresh it and try again." }],
  ["HUMAN_CHECK_UNAVAILABLE", { status: 503, message: "Human verification is temporarily unavailable." }],
]);
const databaseErrors = [
  ["promotion_invalid", "PROMO_INVALID", "That code is not valid for this week.", 400],
  ["promotion_disabled", "PROMO_DISABLED", "This week's code is currently paused."],
  ["promotion_full", "PROMO_FULL", "This week's friends and family spots have all been claimed."],
  ["promotion_already_used", "PROMO_ALREADY_USED", "You already used this week's code."],
  ["promotion_expired", "PROMO_EXPIRED", "That promotion has expired."],
];

function safeKnownError(error) {
  const expected = safeErrors.get(error?.code);
  return expected && error.status === expected.status && error.message === expected.message;
}

function promotionUnavailable() {
  return apiError("PROMO_UNAVAILABLE", "Promotion services are temporarily unavailable.", 503);
}

function databaseError(error) {
  const message = String(error?.message || "").toLowerCase();
  const match = databaseErrors.find(([needle]) => message.includes(needle));
  if (!match) return null;
  return apiError(match[1], match[2], match[3] || 409);
}

export async function onRequestPost({ request, env }) {
  const launchError = launchGateError(env, {
    flag: "LAUNCH_PROMOTIONS_ENABLED",
    code: "PROMOTIONS_DISABLED",
    message: "Promotions are not available yet.",
  });
  if (launchError) return launchError;
  try {
    const user = await requireUser(request, env);
    const body = await readJson(request, 512);
    const turnstileToken = request.headers.get("x-turnstile-token") || "";
    await verifyTurnstile(request, env, turnstileToken);
    const { codeSecret, ipSecret } = requirePromotionSecrets(env);
    const ipHash = await hashPromotionIp(ipSecret, trustedClientIp(request, env));
    const now = new Date();
    const weekKey = easternWeekKey(now);
    const admin = createAdminClient(env);

    const { data: weekRows, error: weekError } = await admin.rpc("ensure_promotion_week", { p_week: weekKey });
    if (weekError || !weekRows?.[0]) throw weekError || new Error("PROMO_WEEK_UNAVAILABLE");
    const week = weekRows[0];
    const { data: attemptAllowed, error: attemptError } = await admin.rpc("claim_promotion_attempt", {
      p_user: user.id,
      p_ip_hash: ipHash,
      p_week: weekKey,
      p_now: now.toISOString(),
    });
    if (attemptError) throw attemptError;
    if (attemptAllowed !== true) {
      return apiError("PROMO_RATE_LIMITED", "Too many attempts. Try again in an hour.", 429);
    }

    const expectedRevision = Number(week.revision);
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error("PROMO_REVISION_INVALID");
    const activeCode = await derivePromoCode(codeSecret, weekKey, expectedRevision);
    const submitted = normalizePromoCode(body?.code);
    const fixedSubmitted = isPromoCode(submitted) ? submitted : "OS-AAAA-AAAA";
    const matches = safeCodeEqual(fixedSubmitted, activeCode);
    if (!matches || !isPromoCode(submitted)) {
      return apiError("PROMO_INVALID", "That code is not valid for this week.", 400);
    }

    const expiresAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1_000).toISOString();
    const { data: granted, error: redemptionError } = await admin.rpc("redeem_promotion", {
      p_user: user.id,
      p_week: weekKey,
      p_expires: expiresAt,
      p_expected_revision: expectedRevision,
    });
    if (redemptionError) return databaseError(redemptionError) || promotionUnavailable();
    if (Number(granted) !== 3) return promotionUnavailable();
    return json({ tripsAdded: 3, expiresAt });
  } catch (error) {
    if (safeKnownError(error)) return apiError(error.code, error.message, error.status);
    if (error?.code === "INVALID_JSON" || error?.code === "REQUEST_TOO_LARGE") {
      return apiError(error.code, error.code === "INVALID_JSON" ? "Invalid request body." : "Request body is too large.", error.status);
    }
    return databaseError(error) || promotionUnavailable();
  }
}
