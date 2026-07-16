import { authenticatedFetch } from "../../lib/authenticatedFetch.js";

export function startPlanningJob(fetchImpl, session, input, turnstileToken) {
  return authenticatedFetch(fetchImpl, session, "/api/planning/jobs", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-turnstile-token": turnstileToken,
    },
    body: JSON.stringify(input),
  });
}

function isCompletion(value) {
  return value
    && typeof value.tripId === "string"
    && Number.isInteger(value.revisionsRemaining)
    && typeof value.revisionDeadline === "string";
}

export function readPlanningJob(fetchImpl, session, jobId) {
  return authenticatedFetch(fetchImpl, session, `/api/planning/jobs/${jobId}`, {
    method: "GET",
  });
}

export async function completePlanningJob(fetchImpl, session, jobId, snapshot) {
  let originalError;
  try {
    const result = await authenticatedFetch(fetchImpl, session, `/api/planning/jobs/${jobId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "complete", snapshot }),
    });
    if (isCompletion(result)) return result;
    originalError = Object.assign(new Error("Trip completion response was lost."), {
      code: "COMPLETION_RESPONSE_LOST",
    });
  } catch (error) {
    if (Number.isInteger(error?.status)) throw error;
    originalError = error;
  }

  try {
    const status = await readPlanningJob(fetchImpl, session, jobId);
    if (status?.status === "completed" && isCompletion(status)) return status;
  } catch {
    // Preserve the original completion failure; status reads are reconciliation only.
  }
  throw originalError;
}

export function releasePlanningJob(fetchImpl, session, jobId, failureCode) {
  return authenticatedFetch(fetchImpl, session, `/api/planning/jobs/${jobId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "release", failureCode }),
  });
}
