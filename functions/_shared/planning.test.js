import { describe, expect, it, vi } from "vitest";
import { authorizeJobCall, reserveJob, usableTripSchema } from "./planning.js";

describe("usableTripSchema", () => {
  it("accepts a complete day with four named stops", () => {
    expect(usableTripSchema.safeParse({
      form: { city: "Lisbon" },
      days: [{
        date: "2026-08-01",
        stops: ["A", "B", "C", "D"].map((name, i) => ({
          name,
          time: `${10 + i}:00`,
          type: "activity",
        })),
      }],
    }).success).toBe(true);
  });

  it("rejects an incomplete day", () => {
    expect(usableTripSchema.safeParse({
      form: { city: "Lisbon" },
      days: [{ date: "2026-08-01", stops: [] }],
    }).success).toBe(false);
  });
});

describe("planning RPC boundaries", () => {
  it("reserves initial and revision jobs for the authenticated owner", async () => {
    const admin = {
      rpc: vi.fn()
        .mockResolvedValueOnce({ data: [{ job_id: "initial-job", expires_at: "later" }], error: null })
        .mockResolvedValueOnce({ data: [{ job_id: "revision-job", expires_at: "later" }], error: null }),
    };

    await expect(reserveJob(admin, "user-1", "initial")).resolves.toMatchObject({
      jobId: "initial-job", kind: "initial", tripId: null,
    });
    await expect(reserveJob(admin, "user-1", "revision", "trip-1")).resolves.toMatchObject({
      jobId: "revision-job", kind: "revision", tripId: "trip-1",
    });
    expect(admin.rpc).toHaveBeenNthCalledWith(1, "reserve_initial_job", { p_user: "user-1" });
    expect(admin.rpc).toHaveBeenNthCalledWith(2, "reserve_revision_job", {
      p_user: "user-1", p_trip: "trip-1",
    });
  });

  it("maps unavailable credits without exposing database errors", async () => {
    const admin = { rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "no_credits" } }) };
    await expect(reserveJob(admin, "user-1", "initial")).rejects.toMatchObject({
      code: "NO_CREDITS", status: 402,
    });
  });

  it("authorizes and consumes one bounded call slot for the owner", async () => {
    const admin = { rpc: vi.fn().mockResolvedValue({ data: true, error: null }) };
    await authorizeJobCall(admin, "user-1", "job-1");
    expect(admin.rpc).toHaveBeenCalledWith("authorize_planning_call", {
      p_user: "user-1", p_job: "job-1",
    });
  });

  it("rejects exhausted, expired, or foreign jobs", async () => {
    const admin = { rpc: vi.fn().mockResolvedValue({ data: false, error: null }) };
    await expect(authorizeJobCall(admin, "user-1", "job-1")).rejects.toMatchObject({
      code: "JOB_NOT_ACTIVE", status: 409,
    });
  });
});
