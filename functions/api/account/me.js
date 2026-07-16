import { requireUser } from "../../_shared/auth.js";
import { readAccountSummary } from "../../_shared/account.js";
import { apiError, json } from "../../_shared/http.js";
import { createAdminClient } from "../../_shared/supabase.js";

const safeErrors = new Map([
  ["AUTH_REQUIRED", { status: 401, message: "Sign in to continue." }],
  ["AUTH_INVALID", { status: 401, message: "Your sign-in link has expired. Sign in again." }],
]);

function isSafeError(error) {
  const expected = safeErrors.get(error?.code);
  return expected && error.status === expected.status && error.message === expected.message;
}

export async function handleAccountMe({ user, admin }) {
  return json(await readAccountSummary(admin, user));
}

export async function onRequestGet({ request, env }) {
  try {
    const user = await requireUser(request, env);
    return await handleAccountMe({ user, admin: createAdminClient(env) });
  } catch (error) {
    if (isSafeError(error)) return apiError(error.code, error.message, error.status);
    return apiError("ACCOUNT_UNAVAILABLE", "Account services are temporarily unavailable.", 503);
  }
}
