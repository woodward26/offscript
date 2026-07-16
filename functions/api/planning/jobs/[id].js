import { requireUser } from "../../../_shared/auth.js";
import { apiError, json, readJson } from "../../../_shared/http.js";
import { usableTripSchema } from "../../../_shared/planning.js";
import { createAdminClient } from "../../../_shared/supabase.js";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const failurePattern = /^[A-Za-z0-9_]{1,80}$/;

const completionErrors = [
  ["revision_expired", "REVISION_EXPIRED", "This trip's revision window has ended."],
  ["credit_expired", "CREDIT_EXPIRED", "The reserved promotional credit has expired."],
  ["no_revisions", "NO_REVISIONS", "This trip has no revisions remaining."],
  ["job_not_active", "JOB_NOT_ACTIVE", "Planning job is no longer active."],
];

function completionFailure(error) {
  const message = String(error?.message || "");
  const known = completionErrors.find(([needle]) => message.includes(needle));
  if (known) return { code: known[1], message: known[2], status: 409, failure: known[0] };
  return {
    code: "JOB_COMPLETION_FAILED",
    message: "The trip could not be saved.",
    status: 503,
    failure: "completion_failed",
  };
}

function publicError(error) {
  if ((error?.code === "AUTH_REQUIRED" || error?.code === "AUTH_INVALID") && Number.isInteger(error.status)) {
    return apiError(error.code, error.message, error.status);
  }
  if (error?.code === "INVALID_JSON" || error?.code === "REQUEST_TOO_LARGE") {
    return apiError(error.code, error.code === "INVALID_JSON" ? "Invalid request body." : "Request body is too large.", error.status);
  }
  return apiError("PLANNING_UNAVAILABLE", "Planning services are temporarily unavailable.", 503);
}

async function release(admin, userId, jobId, failureCode) {
  const { data, error } = await admin.rpc("release_planning_job", {
    p_user: userId,
    p_job: jobId,
    p_failure: failureCode,
  });
  if (error) throw error;
  return data === true;
}

export async function onRequestPatch({ request, env, params }) {
  try {
    const user = await requireUser(request, env);
    const jobId = params?.id || "";
    if (!uuidPattern.test(jobId)) return apiError("INVALID_JOB", "Planning job is invalid.", 400);
    const body = await readJson(request, 500_000);
    const admin = createAdminClient(env);

    if (body?.action === "release") {
      if (!failurePattern.test(body.failureCode || "")) {
        return apiError("INVALID_FAILURE_CODE", "Failure code is invalid.", 400);
      }
      const released = await release(admin, user.id, jobId, body.failureCode);
      if (!released) return apiError("JOB_NOT_ACTIVE", "Planning job is no longer active.", 409);
      return json({ released: true });
    }

    if (body?.action !== "complete") {
      return apiError("INVALID_ACTION", "Choose complete or release.", 400);
    }
    const parsed = usableTripSchema.safeParse(body.snapshot);
    if (!parsed.success) {
      await release(admin, user.id, jobId, "invalid_trip").catch(() => false);
      return apiError("INVALID_TRIP", "The itinerary is incomplete.", 422);
    }

    let completion;
    try {
      completion = await admin.rpc("complete_planning_job", {
        p_user: user.id,
        p_job: jobId,
        p_snapshot: parsed.data,
      });
    } catch (error) {
      const failure = completionFailure(error);
      await release(admin, user.id, jobId, failure.failure).catch(() => false);
      return apiError(failure.code, failure.message, failure.status);
    }
    const { data, error } = completion;
    if (error || !data?.[0]) {
      const failure = completionFailure(error);
      await release(admin, user.id, jobId, failure.failure).catch(() => false);
      return apiError(failure.code, failure.message, failure.status);
    }
    const row = data[0];
    return json({
      tripId: row.trip_id,
      revisionsRemaining: row.revisions_remaining,
      revisionDeadline: row.revision_deadline,
    });
  } catch (error) {
    return publicError(error);
  }
}

export async function onRequestGet({ request, env, params }) {
  try {
    const user = await requireUser(request, env);
    const jobId = params?.id || "";
    if (!uuidPattern.test(jobId)) return apiError("INVALID_JOB", "Planning job is invalid.", 400);
    const admin = createAdminClient(env);
    const { data: job, error: jobError } = await admin.from("planning_jobs")
      .select("status,trip_id")
      .eq("id", jobId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (jobError) throw jobError;
    if (!job) return apiError("JOB_NOT_FOUND", "Planning job was not found.", 404);
    if (job.status !== "completed") return json({ status: job.status });

    const { data: trip, error: tripError } = await admin.from("trips")
      .select("id,revisions_remaining,revision_deadline")
      .eq("id", job.trip_id)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (tripError || !trip) throw tripError || new Error("COMPLETED_TRIP_NOT_FOUND");
    return json({
      status: "completed",
      tripId: trip.id,
      revisionsRemaining: trip.revisions_remaining,
      revisionDeadline: trip.revision_deadline,
    });
  } catch (error) {
    return publicError(error);
  }
}
