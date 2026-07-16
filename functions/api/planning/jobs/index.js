import { requireUser } from "../../../_shared/auth.js";
import { apiError, json, readJson } from "../../../_shared/http.js";
import { reserveJob } from "../../../_shared/planning.js";
import { createAdminClient } from "../../../_shared/supabase.js";
import { verifyTurnstile } from "../../../_shared/turnstile.js";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const safeCodes = new Set([
  "AUTH_REQUIRED", "AUTH_INVALID", "NO_CREDITS", "TRIP_NOT_FOUND",
  "REVISION_EXPIRED", "NO_REVISIONS", "ACTIVE_JOB_EXISTS", "JOB_RESERVATION_FAILED",
]);

function publicError(error) {
  if (safeCodes.has(error?.code) && Number.isInteger(error.status)) {
    return apiError(error.code, error.message, error.status);
  }
  if (error?.code === "INVALID_JSON" || error?.code === "REQUEST_TOO_LARGE") {
    return apiError(error.code, error.code === "INVALID_JSON" ? "Invalid request body." : "Request body is too large.", error.status);
  }
  if (error?.code?.startsWith?.("HUMAN_CHECK_")) {
    return apiError(error.code, error.message, error.status);
  }
  return apiError("PLANNING_UNAVAILABLE", "Planning services are temporarily unavailable.", 503);
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await requireUser(request, env);
    const body = await readJson(request, 10_000);
    const kind = body?.kind;
    if (kind !== "initial" && kind !== "revision") {
      return apiError("INVALID_JOB", "Choose an initial or revision planning job.", 400);
    }
    if (kind === "revision" && !uuidPattern.test(body.tripId || "")) {
      return apiError("TRIP_REQUIRED", "Choose a trip to revise.", 400);
    }
    await verifyTurnstile(request, env, request.headers.get("x-turnstile-token") || "");
    const job = await reserveJob(createAdminClient(env), user.id, kind, body.tripId);
    return json(job, 201);
  } catch (error) {
    return publicError(error);
  }
}
