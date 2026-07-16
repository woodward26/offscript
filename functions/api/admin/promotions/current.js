import { requireAdmin, requireUser } from "../../../_shared/auth.js";
import { apiError, json } from "../../../_shared/http.js";
import {
  derivePromoCode,
  easternWeekExpiresAt,
  easternWeekKey,
  requirePromotionSecrets,
} from "../../../_shared/promotions.js";
import { createAdminClient } from "../../../_shared/supabase.js";

const safeErrors = new Map([
  ["AUTH_REQUIRED", { status: 401, message: "Sign in to continue." }],
  ["AUTH_INVALID", { status: 401, message: "Your sign-in link has expired. Sign in again." }],
  ["ADMIN_REQUIRED", { status: 403, message: "Administrator access required." }],
]);

function isSafeError(error) {
  const expected = safeErrors.get(error?.code);
  return expected && error.status === expected.status && error.message === expected.message;
}

export function promotionAdminError(error) {
  if (isSafeError(error)) return apiError(error.code, error.message, error.status);
  if (error?.code === "INVALID_JSON" || error?.code === "REQUEST_TOO_LARGE") {
    return apiError(error.code, error.code === "INVALID_JSON" ? "Invalid request body." : "Request body is too large.", error.status);
  }
  return apiError("PROMO_ADMIN_UNAVAILABLE", "Promotion administration is temporarily unavailable.", 503);
}

export async function promotionState(row, env, weekKey) {
  const { codeSecret } = requirePromotionSecrets(env, { includeIp: false });
  const revision = Number(row?.revision);
  const usedCount = Number(row?.redemption_count);
  const limit = Number(row?.redemption_limit);
  if (!Number.isInteger(revision) || revision < 0 || !Number.isInteger(usedCount)
    || usedCount < 0 || limit !== 25 || typeof row?.active !== "boolean") {
    throw new Error("PROMO_WEEK_INVALID");
  }
  return {
    weekKey,
    code: await derivePromoCode(codeSecret, weekKey, revision),
    revision,
    active: row.active,
    usedCount,
    limit,
    codeExpiresAt: new Date(easternWeekExpiresAt(weekKey)).toISOString(),
  };
}

export async function authorizePromotionAdmin(request, env) {
  const user = await requireUser(request, env);
  requireAdmin(user);
  requirePromotionSecrets(env, { includeIp: false });
  return { user, admin: createAdminClient(env), weekKey: easternWeekKey(new Date()) };
}

export async function onRequestGet({ request, env }) {
  try {
    const { admin, weekKey } = await authorizePromotionAdmin(request, env);
    const { data, error } = await admin.rpc("ensure_promotion_week", { p_week: weekKey });
    if (error || !data?.[0]) throw error || new Error("PROMO_WEEK_UNAVAILABLE");
    return json(await promotionState(data[0], env, weekKey));
  } catch (error) {
    return promotionAdminError(error);
  }
}
