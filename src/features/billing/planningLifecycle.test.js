import { describe, expect, it } from "vitest";
import {
  beginPlanningOperation,
  endPlanningOperation,
  matchingRevisionMetadata,
  planningMutationIsLocked,
  planningSessionIdentity,
  planningSessionIsCurrent,
  revisionIsEligible,
} from "./planningLifecycle.js";

describe("planning lifecycle guards", () => {
  it("never associates an unassociated preview from the newest account trip", () => {
    expect(matchingRevisionMetadata(null, {
      id: "different-trip", revisionsRemaining: 2, revisionDeadline: "later",
    })).toBeNull();
  });

  it("refreshes metadata only for the already-associated trip", () => {
    expect(matchingRevisionMetadata("trip-1", {
      id: "trip-1", revisionsRemaining: 1, revisionDeadline: "later",
    })).toEqual({ revisionsRemaining: 1, revisionDeadline: "later" });
    expect(matchingRevisionMetadata("trip-1", {
      id: "trip-2", revisionsRemaining: 2, revisionDeadline: "other",
    })).toBeNull();
  });

  it("admits only one synchronous operation until released", () => {
    const guard = { current: false };
    expect(beginPlanningOperation(guard)).toBe(true);
    expect(beginPlanningOperation(guard)).toBe(false);
    endPlanningOperation(guard);
    expect(beginPlanningOperation(guard)).toBe(true);
  });

  it("tracks user identity across token refreshes and rejects account changes", () => {
    const initiating = planningSessionIdentity({ user: { id: "user-1" }, access_token: "old" });
    expect(planningSessionIsCurrent(initiating, {
      user: { id: "user-1" }, access_token: "refreshed",
    })).toBe(true);
    expect(planningSessionIsCurrent(initiating, {
      user: { id: "user-2" }, access_token: "other",
    })).toBe(false);
    expect(planningSessionIsCurrent(initiating, null)).toBe(false);
  });

  it("allows revisions only before a parseable future deadline", () => {
    const now = Date.parse("2026-07-15T12:00:00.000Z");
    expect(revisionIsEligible({
      tripId: "trip-1",
      revisionsRemaining: 1,
      revisionDeadline: "2026-07-15T12:00:00.001Z",
    }, now)).toBe(true);
    expect(revisionIsEligible({
      tripId: "trip-1",
      revisionsRemaining: 1,
      revisionDeadline: "2026-07-15T12:00:00.000Z",
    }, now)).toBe(false);
    expect(revisionIsEligible({
      tripId: "trip-1",
      revisionsRemaining: 1,
      revisionDeadline: "2026-07-14T12:00:00.000Z",
    }, now)).toBe(false);
  });

  it.each([undefined, null, "", "not-a-date"])(
    "rejects missing or invalid revision deadline %s",
    (revisionDeadline) => {
      expect(revisionIsEligible({
        tripId: "trip-1",
        revisionsRemaining: 2,
        revisionDeadline,
      }, Date.parse("2026-07-15T12:00:00.000Z"))).toBe(false);
    },
  );

  it("requires an associated trip and a positive revision count", () => {
    const revisionDeadline = "2026-07-16T12:00:00.000Z";
    const now = Date.parse("2026-07-15T12:00:00.000Z");
    expect(revisionIsEligible({ tripId: null, revisionsRemaining: 2, revisionDeadline }, now)).toBe(false);
    expect(revisionIsEligible({ tripId: "trip-1", revisionsRemaining: 0, revisionDeadline }, now)).toBe(false);
    expect(revisionIsEligible({ tripId: "trip-1", revisionsRemaining: undefined, revisionDeadline }, now)).toBe(false);
  });

  it("locks mutations synchronously for either planning guard and unlocks after release", () => {
    const generation = { current: false };
    const revision = { current: false };
    expect(planningMutationIsLocked(generation, revision)).toBe(false);
    beginPlanningOperation(generation);
    expect(planningMutationIsLocked(generation, revision)).toBe(true);
    endPlanningOperation(generation);
    expect(planningMutationIsLocked(generation, revision)).toBe(false);
    beginPlanningOperation(revision);
    expect(planningMutationIsLocked(generation, revision)).toBe(true);
    endPlanningOperation(revision);
    expect(planningMutationIsLocked(generation, revision)).toBe(false);
  });
});
