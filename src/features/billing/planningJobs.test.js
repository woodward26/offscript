import { describe, expect, it, vi } from "vitest";
import {
  completePlanningJob,
  readPlanningJob,
  releasePlanningJob,
  startPlanningJob,
} from "./planningJobs.js";

const session = { access_token: "access-token" };
const jobId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("planning job browser client", () => {
  it("starts a job with auth and the one-time Turnstile token", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ jobId }), { status: 201 }));
    await startPlanningJob(fetchImpl, session, { kind: "initial" }, "human-token");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/planning/jobs");
    expect(init.method).toBe("POST");
    expect(init.headers.get("authorization")).toBe("Bearer access-token");
    expect(init.headers.get("x-turnstile-token")).toBe("human-token");
  });

  it("completes and releases jobs through the authenticated owner route", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        tripId: "trip-1",
        revisionsRemaining: 2,
        revisionDeadline: "2026-08-08T00:00:00Z",
      })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ released: true })));
    const snapshot = { form: { city: "Lisbon" }, days: [] };

    await completePlanningJob(fetchImpl, session, jobId, snapshot);
    await releasePlanningJob(fetchImpl, session, jobId, "PROVIDER_FAILED");

    expect(fetchImpl.mock.calls[0][0]).toBe(`/api/planning/jobs/${jobId}`);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ action: "complete", snapshot });
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({
      action: "release", failureCode: "PROVIDER_FAILED",
    });
    expect(fetchImpl.mock.calls[1][1].headers.get("authorization")).toBe("Bearer access-token");
  });

  it("reconciles a lost completion response without completing twice", async () => {
    const lostResponse = new TypeError("network connection lost");
    const completed = {
      status: "completed",
      tripId: "trip-1",
      revisionsRemaining: 2,
      revisionDeadline: "2026-08-08T00:00:00Z",
    };
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(lostResponse)
      .mockResolvedValueOnce(new Response(JSON.stringify(completed)));

    await expect(completePlanningJob(fetchImpl, session, jobId, { form: {}, days: [] }))
      .resolves.toEqual(completed);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][1].method).toBe("PATCH");
    expect(fetchImpl.mock.calls[1][1].method).toBe("GET");
  });

  it("reconciles an empty successful completion response", async () => {
    const completed = {
      status: "completed",
      tripId: "trip-1",
      revisionsRemaining: 1,
      revisionDeadline: "2026-08-08T00:00:00Z",
    };
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(completed)));

    await expect(completePlanningJob(fetchImpl, session, jobId, {})).resolves.toEqual(completed);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("rethrows the original completion failure when status is not completed", async () => {
    const lostResponse = new TypeError("network connection lost");
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(lostResponse)
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "reserved" })));

    await expect(completePlanningJob(fetchImpl, session, jobId, {})).rejects.toBe(lostResponse);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("reads planning status with the initiating authenticated session", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "reserved" })));
    await readPlanningJob(fetchImpl, session, jobId);
    expect(fetchImpl).toHaveBeenCalledWith(`/api/planning/jobs/${jobId}`, expect.objectContaining({
      method: "GET",
      headers: expect.objectContaining({ get: expect.any(Function) }),
    }));
    expect(fetchImpl.mock.calls[0][1].headers.get("authorization")).toBe("Bearer access-token");
  });
});
