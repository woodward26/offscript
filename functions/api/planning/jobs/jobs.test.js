// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  verifyTurnstile: vi.fn(),
  createAdminClient: vi.fn(),
  reserveJob: vi.fn(),
}));

vi.mock("../../../_shared/auth.js", () => ({ requireUser: mocks.requireUser }));
vi.mock("../../../_shared/turnstile.js", () => ({ verifyTurnstile: mocks.verifyTurnstile }));
vi.mock("../../../_shared/supabase.js", () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock("../../../_shared/planning.js", async (importOriginal) => ({
  ...(await importOriginal()),
  reserveJob: mocks.reserveJob,
}));

import { onRequestPost } from "./index.js";
import { onRequestGet, onRequestPatch } from "./[id].js";

const jobId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const tripId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const snapshot = {
  form: { city: "Lisbon" },
  days: [{
    date: "2026-08-01",
    stops: ["A", "B", "C", "D"].map((name, i) => ({ name, time: `${10 + i}:00`, type: "activity" })),
  }],
};

function request(url, body, headers = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer token", ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "user-1" });
  mocks.verifyTurnstile.mockResolvedValue(undefined);
  mocks.createAdminClient.mockReturnValue({ rpc: vi.fn() });
  mocks.reserveJob.mockResolvedValue({ jobId, kind: "initial", tripId: null, expiresAt: "later" });
});

describe("POST /api/planning/jobs", () => {
  it("verifies Turnstile once before reserving an initial job", async () => {
    const req = request("https://offscript.test/api/planning/jobs", { kind: "initial" }, {
      "x-turnstile-token": "single-use-token",
    });
    const response = await onRequestPost({ request: req, env: { OFFSCRIPT_ENV: "test" } });

    expect(response.status).toBe(201);
    expect(mocks.verifyTurnstile).toHaveBeenCalledWith(req, { OFFSCRIPT_ENV: "test" }, "single-use-token");
    expect(mocks.reserveJob).toHaveBeenCalledWith(expect.anything(), "user-1", "initial", undefined);
  });

  it("requires a trip id for a revision job", async () => {
    const response = await onRequestPost({
      request: request("https://offscript.test/api/planning/jobs", { kind: "revision" }, {
        "x-turnstile-token": "single-use-token",
      }),
      env: { OFFSCRIPT_ENV: "test" },
    });
    expect(response.status).toBe(400);
    expect(mocks.verifyTurnstile).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/planning/jobs/:id", () => {
  it("rejects an unusable completion snapshot before calling the RPC", async () => {
    const admin = { rpc: vi.fn().mockResolvedValue({ data: true, error: null }) };
    mocks.createAdminClient.mockReturnValue(admin);
    const response = await onRequestPatch({
      request: request(`https://offscript.test/api/planning/jobs/${jobId}`, {
        action: "complete", snapshot: { form: { city: "Lisbon" }, days: [] },
      }),
      env: {}, params: { id: jobId },
    });

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "INVALID_TRIP" } });
    expect(admin.rpc).toHaveBeenCalledWith("release_planning_job", {
      p_user: "user-1", p_job: jobId, p_failure: "invalid_trip",
    });
  });

  it("completes a usable owned job and returns revision state", async () => {
    const admin = { rpc: vi.fn().mockResolvedValue({
      data: [{ trip_id: tripId, revisions_remaining: 2, revision_deadline: "2026-08-08T00:00:00Z" }],
      error: null,
    }) };
    mocks.createAdminClient.mockReturnValue(admin);
    const response = await onRequestPatch({
      request: request(`https://offscript.test/api/planning/jobs/${jobId}`, { action: "complete", snapshot }),
      env: {}, params: { id: jobId },
    });

    expect(response.status).toBe(200);
    expect(admin.rpc).toHaveBeenCalledWith("complete_planning_job", {
      p_user: "user-1", p_job: jobId, p_snapshot: snapshot,
    });
    await expect(response.json()).resolves.toEqual({
      tripId, revisionsRemaining: 2, revisionDeadline: "2026-08-08T00:00:00Z",
    });
  });

  it("releases the reservation when completion expires at commit time", async () => {
    const admin = { rpc: vi.fn()
      .mockResolvedValueOnce({ data: null, error: { message: "revision_expired" } })
      .mockResolvedValueOnce({ data: true, error: null }) };
    mocks.createAdminClient.mockReturnValue(admin);
    const response = await onRequestPatch({
      request: request(`https://offscript.test/api/planning/jobs/${jobId}`, { action: "complete", snapshot }),
      env: {}, params: { id: jobId },
    });

    expect(response.status).toBe(409);
    expect(admin.rpc).toHaveBeenNthCalledWith(2, "release_planning_job", {
      p_user: "user-1", p_job: jobId, p_failure: "revision_expired",
    });
    await expect(response.json()).resolves.toMatchObject({ error: { code: "REVISION_EXPIRED" } });
  });

  it("releases an expired promotional credit reservation at completion", async () => {
    const admin = { rpc: vi.fn()
      .mockResolvedValueOnce({ data: null, error: { message: "credit_expired" } })
      .mockResolvedValueOnce({ data: true, error: null }) };
    mocks.createAdminClient.mockReturnValue(admin);
    const response = await onRequestPatch({
      request: request(`https://offscript.test/api/planning/jobs/${jobId}`, { action: "complete", snapshot }),
      env: {}, params: { id: jobId },
    });

    expect(response.status).toBe(409);
    expect(admin.rpc).toHaveBeenNthCalledWith(2, "release_planning_job", {
      p_user: "user-1", p_job: jobId, p_failure: "credit_expired",
    });
    await expect(response.json()).resolves.toMatchObject({ error: { code: "CREDIT_EXPIRED" } });
  });

  it("releases the reservation when the completion RPC throws", async () => {
    const admin = { rpc: vi.fn()
      .mockRejectedValueOnce(new Error("connection reset"))
      .mockResolvedValueOnce({ data: true, error: null }) };
    mocks.createAdminClient.mockReturnValue(admin);
    const response = await onRequestPatch({
      request: request(`https://offscript.test/api/planning/jobs/${jobId}`, { action: "complete", snapshot }),
      env: {}, params: { id: jobId },
    });

    expect(response.status).toBe(503);
    expect(admin.rpc).toHaveBeenNthCalledWith(2, "release_planning_job", {
      p_user: "user-1", p_job: jobId, p_failure: "completion_failed",
    });
  });

  it("releases a failed job without decrementing a revision", async () => {
    const admin = { rpc: vi.fn().mockResolvedValue({ data: true, error: null }) };
    mocks.createAdminClient.mockReturnValue(admin);
    const response = await onRequestPatch({
      request: request(`https://offscript.test/api/planning/jobs/${jobId}`, {
        action: "release", failureCode: "PROVIDER_FAILED",
      }),
      env: {}, params: { id: jobId },
    });

    expect(response.status).toBe(200);
    expect(admin.rpc).toHaveBeenCalledWith("release_planning_job", {
      p_user: "user-1", p_job: jobId, p_failure: "PROVIDER_FAILED",
    });
  });

  it("rejects unsafe release failure codes", async () => {
    const response = await onRequestPatch({
      request: request(`https://offscript.test/api/planning/jobs/${jobId}`, {
        action: "release", failureCode: "contains spaces and secrets",
      }),
      env: {}, params: { id: jobId },
    });
    expect(response.status).toBe(400);
  });
});

describe("GET /api/planning/jobs/:id", () => {
  it("returns an owner-scoped completed job for reconciliation with no-store", async () => {
    const jobMaybeSingle = vi.fn().mockResolvedValue({
      data: { status: "completed", trip_id: tripId }, error: null,
    });
    const jobOwnerEq = vi.fn().mockReturnValue({ maybeSingle: jobMaybeSingle });
    const jobIdEq = vi.fn().mockReturnValue({ eq: jobOwnerEq });
    const tripMaybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: tripId,
        revisions_remaining: 1,
        revision_deadline: "2026-08-08T00:00:00Z",
      },
      error: null,
    });
    const tripOwnerEq = vi.fn().mockReturnValue({ maybeSingle: tripMaybeSingle });
    const tripIdEq = vi.fn().mockReturnValue({ eq: tripOwnerEq });
    const admin = {
      from: vi.fn((table) => ({
        select: () => ({ eq: table === "planning_jobs" ? jobIdEq : tripIdEq }),
      })),
    };
    mocks.createAdminClient.mockReturnValue(admin);

    const response = await onRequestGet({
      request: request(`https://offscript.test/api/planning/jobs/${jobId}`, {}),
      env: {}, params: { id: jobId },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(jobIdEq).toHaveBeenCalledWith("id", jobId);
    expect(jobOwnerEq).toHaveBeenCalledWith("user_id", "user-1");
    expect(tripIdEq).toHaveBeenCalledWith("id", tripId);
    expect(tripOwnerEq).toHaveBeenCalledWith("owner_id", "user-1");
    await expect(response.json()).resolves.toEqual({
      status: "completed",
      tripId,
      revisionsRemaining: 1,
      revisionDeadline: "2026-08-08T00:00:00Z",
    });
  });

  it("does not reveal a foreign job", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const ownerEq = vi.fn().mockReturnValue({ maybeSingle });
    const idEq = vi.fn().mockReturnValue({ eq: ownerEq });
    mocks.createAdminClient.mockReturnValue({
      from: vi.fn().mockReturnValue({ select: () => ({ eq: idEq }) }),
    });

    const response = await onRequestGet({
      request: request(`https://offscript.test/api/planning/jobs/${jobId}`, {}),
      env: {}, params: { id: jobId },
    });

    expect(response.status).toBe(404);
    expect(ownerEq).toHaveBeenCalledWith("user_id", "user-1");
  });
});
