import { z } from "zod";

const stopSchema = z.object({
  name: z.string().min(1),
  time: z.string().min(1),
  type: z.string().min(1),
}).passthrough();

const daySchema = z.object({
  date: z.string().min(8),
  stops: z.array(stopSchema).length(4),
}).passthrough();

export const usableTripSchema = z.object({
  form: z.object({ city: z.string().min(1) }).passthrough(),
  days: z.array(daySchema).min(1).max(10),
  meta: z.record(z.string(), z.unknown()).nullable().optional(),
});

const reservationErrors = [
  ["no_credits", "NO_CREDITS", 402, "You need a trip credit to start planning."],
  ["trip_not_found", "TRIP_NOT_FOUND", 404, "That trip is not available."],
  ["revision_expired", "REVISION_EXPIRED", 409, "This trip's revision window has ended."],
  ["no_revisions", "NO_REVISIONS", 409, "This trip has no revisions remaining."],
  ["active_job_exists", "ACTIVE_JOB_EXISTS", 409, "Another planning request is already active."],
];

function reservationFailure(error) {
  const message = String(error?.message || "");
  const known = reservationErrors.find(([needle]) => message.includes(needle));
  if (known) {
    return Object.assign(new Error(known[3]), { code: known[1], status: known[2] });
  }
  return Object.assign(new Error("Planning could not be started."), {
    code: "JOB_RESERVATION_FAILED",
    status: 409,
  });
}

export async function reserveJob(admin, userId, kind, tripId) {
  const fn = kind === "revision" ? "reserve_revision_job" : "reserve_initial_job";
  const args = kind === "revision"
    ? { p_user: userId, p_trip: tripId }
    : { p_user: userId };
  const { data, error } = await admin.rpc(fn, args);
  if (error || !data?.[0]) throw reservationFailure(error);
  const row = data[0];
  return {
    jobId: row.job_id,
    kind,
    tripId: tripId || null,
    expiresAt: row.expires_at,
    revisionsRemaining: null,
  };
}

export async function authorizeJobCall(admin, userId, jobId) {
  const { data, error } = await admin.rpc("authorize_planning_call", {
    p_user: userId,
    p_job: jobId,
  });
  if (error || data !== true) {
    throw Object.assign(new Error("Planning job is no longer active."), {
      code: "JOB_NOT_ACTIVE",
      status: 409,
    });
  }
}
