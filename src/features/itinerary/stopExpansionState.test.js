import { describe, expect, it, vi } from "vitest";
import * as stopState from "./stopExpansionState.js";

const {
  findAffectedStop,
  focusAndScrollStop,
  reconcileOpenStops,
  stopIdentity,
  toggleOpenStop,
} = stopState;

const stop = (name, extra = {}) => ({ name, time: "10:00 AM", area: "Center", type: "activity", ...extra });

describe("stop expansion state", () => {
  it("toggles one open stop independently per day", () => {
    expect(toggleOpenStop({}, 0, 1)).toEqual({ 0: 1 });
    expect(toggleOpenStop({ 0: 1, 1: 0 }, 0, 2)).toEqual({ 0: 2, 1: 0 });
    expect(toggleOpenStop({ 0: 2, 1: 0 }, 0, 2)).toEqual({ 0: null, 1: 0 });
  });

  it("uses explicit ids and deterministic duplicate-name fallbacks", () => {
    const duplicates = [stop("Gallery"), stop("Gallery"), stop("Gallery", { id: "venue-9" })];
    expect(stopIdentity(duplicates[0], duplicates, 0)).not.toBe(stopIdentity(duplicates[1], duplicates, 1));
    expect(stopIdentity(duplicates[2], duplicates, 2)).toBe("id:venue-9");
  });

  it("preserves the same open stop after a reorder and closes removed stops", () => {
    const cafe = stop("Cafe", { id: "cafe" });
    const gallery = stop("Gallery", { id: "gallery" });
    const oldDays = [{ stops: [cafe, gallery] }];
    const reordered = [{ stops: [gallery, cafe] }];

    expect(reconcileOpenStops({ 0: 1 }, oldDays, reordered)).toEqual({ 0: 0 });
    expect(reconcileOpenStops({ 0: 1 }, oldDays, [{ stops: [cafe] }])).toEqual({ 0: null });
  });

  it.each([
    { label: "explicit-id", openIndex: 0, direction: 1, first: stop("Cafe", { id: "cafe", cost: "$12", custom: "kept" }), second: stop("Gallery", { id: "gallery" }) },
    { label: "fallback", openIndex: 1, direction: -1, first: stop("Cafe"), second: stop("Gallery", { cost: "$18", custom: "kept" }) },
  ])("moves the complete $label venue identity with an expanded stop", ({ openIndex, direction, first, second }) => {
    expect(typeof stopState.moveStopWithinDay).toBe("function");
    const oldDay = { enriched: true, stops: [first, second] };
    const movedStop = oldDay.stops[openIndex];
    const movedDay = stopState.moveStopWithinDay(oldDay, openIndex, direction);
    const nextIndex = openIndex + direction;

    expect(movedDay.stops[nextIndex]).toMatchObject({
      name: movedStop.name,
      cost: movedStop.cost,
      custom: movedStop.custom,
      time: oldDay.stops[nextIndex].time,
    });
    expect(movedDay.stops[nextIndex].id).toBe(movedStop.id);
    expect(movedDay.stops[nextIndex].go).toBeUndefined();
    expect(reconcileOpenStops({ 0: openIndex }, [oldDay], [movedDay])).toEqual({ 0: nextIndex });
  });

  it("moves open state with its day when days reorder and survives retiming", () => {
    const market = stop("Market", { time: "9:00 AM" });
    const museum = stop("Museum", { time: "1:00 PM" });
    const oldDays = [
      { date: "Friday", theme: "Markets", stops: [market] },
      { date: "Saturday", theme: "Culture", stops: [museum] },
    ];
    const reordered = [
      { date: "Saturday", theme: "Culture", stops: [{ ...museum, time: "2:00 PM" }] },
      { date: "Friday", theme: "Markets", stops: [{ ...market, time: "10:00 AM" }] },
    ];

    expect(reconcileOpenStops({ 0: 0 }, oldDays, reordered)).toEqual({ 1: 0 });
  });

  it("reconciles from surviving next days after a removal and reorder", () => {
    const removed = { id: "removed", date: "Friday", stops: [stop("Gone", { id: "gone" })] };
    const surviving = { id: "surviving", date: "Saturday", stops: [stop("Museum", { id: "museum" })] };

    expect(reconcileOpenStops(
      { 0: 0, 1: 0 },
      [removed, surviving],
      [{ ...surviving, stops: [{ ...surviving.stops[0], time: "2:00 PM" }] }],
    )).toEqual({ 0: 0 });
  });

  it("ignores inserted days, clears all removed days, and disambiguates duplicate day labels", () => {
    const marketDay = { date: "Friday", theme: "Explore", stops: [stop("Market", { id: "market" })] };
    const museumDay = { date: "Friday", theme: "Explore", stops: [stop("Museum", { id: "museum" })] };
    const inserted = { date: "Thursday", theme: "Arrival", stops: [stop("Hotel")] };

    expect(reconcileOpenStops(
      { 0: 0, 1: 0 },
      [marketDay, museumDay],
      [inserted, museumDay, marketDay],
    )).toEqual({ 1: 0, 2: 0 });
    expect(reconcileOpenStops({ 0: 0 }, [marketDay], [inserted])).toEqual({});
  });

  it("creates unique stable render identities for duplicate explicit ids and day contexts", () => {
    expect(typeof stopState.stopDomId).toBe("function");
    const duplicateA = stop("Cafe", { id: "duplicate" });
    const duplicateB = stop("Gallery", { id: "duplicate" });
    const dayA = { date: "Friday", theme: "Explore", stops: [duplicateA, duplicateB] };
    const dayB = { date: "Friday", theme: "Explore", stops: [duplicateA] };
    const days = [dayA, dayB];

    const identities = dayA.stops.map((item, index) => stopIdentity(item, dayA.stops, index));
    expect(new Set(identities).size).toBe(2);
    expect(stopIdentity(duplicateA, [duplicateB, duplicateA], 1)).toBe(identities[0]);

    const domIds = [
      stopState.stopDomId(duplicateA, dayA.stops, 0, dayA, days, 0),
      stopState.stopDomId(duplicateB, dayA.stops, 1, dayA, days, 0),
      stopState.stopDomId(duplicateA, dayB.stops, 0, dayB, days, 1),
    ];
    expect(new Set(domIds).size).toBe(3);
  });

  it("resolves duplicate alert names from explicit day and stop context", () => {
    const days = [
      { date: "Friday", stops: [stop("Market", { id: "market-friday" })] },
      { date: "Saturday", stops: [stop("Market"), stop("Market", { id: "market-late" })] },
    ];

    expect(findAffectedStop(days, { name: "Market", stopId: "market-late" })).toEqual({ dayIndex: 1, stopIndex: 1 });
    expect(findAffectedStop(days, { name: "Market", dayIndex: 1, stopIndex: 1 })).toEqual({ dayIndex: 1, stopIndex: 1 });
    expect(findAffectedStop(days, { name: "Market", date: "Saturday" })).toEqual({ dayIndex: 1, stopIndex: 0 });
    expect(findAffectedStop(days, { name: "Market" })).toEqual({ dayIndex: 0, stopIndex: 0 });
    expect(findAffectedStop(days, { name: "Missing" })).toBeNull();
  });

  it("fails safely for a stale explicit stop id unless exact context corroborates the target", () => {
    const days = [
      { date: "Friday", stops: [stop("Market", { id: "current-market" })] },
      { date: "Saturday", stops: [stop("Market", { id: "other-market" })] },
    ];

    expect(findAffectedStop(days, { name: "Market", stopId: "stale-market" })).toBeNull();
    expect(findAffectedStop(days, { name: "Market", stopId: "stale-market", dayIndex: 1, stopIndex: 0 })).toEqual({ dayIndex: 1, stopIndex: 0 });
    expect(findAffectedStop(days, { name: "Market", stopId: "stale-market", date: "Friday" })).toEqual({ dayIndex: 0, stopIndex: 0 });
    expect(findAffectedStop(days, { name: "Market" })).toEqual({ dayIndex: 0, stopIndex: 0 });
  });

  it("uses explicit context to disambiguate duplicated stop ids", () => {
    const days = [
      { date: "Friday", stops: [stop("Market", { id: "duplicate-id" })] },
      { date: "Saturday", stops: [stop("Market", { id: "duplicate-id" })] },
    ];

    expect(findAffectedStop(days, {
      name: "Market",
      stopId: "duplicate-id",
      dayIndex: 1,
      stopIndex: 0,
    })).toEqual({ dayIndex: 1, stopIndex: 0 });
  });

  it("focuses and scrolls through animation frame with an immediate fallback", () => {
    const element = { focus: vi.fn(), scrollIntoView: vi.fn() };
    const scheduler = vi.fn((callback) => callback());
    focusAndScrollStop(element, scheduler);
    expect(scheduler).toHaveBeenCalledTimes(1);
    expect(element.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(element.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });

    const fallback = { focus: vi.fn(), scrollIntoView: vi.fn() };
    focusAndScrollStop(fallback, null);
    expect(fallback.focus).toHaveBeenCalledTimes(1);
    expect(fallback.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("uses auto scrolling for reduced motion and smooth scrolling otherwise", () => {
    const reduced = { focus: vi.fn(), scrollIntoView: vi.fn() };
    focusAndScrollStop(reduced, (callback) => callback(), () => ({ matches: true }));
    expect(reduced.scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "center" });

    const animated = { focus: vi.fn(), scrollIntoView: vi.fn() };
    focusAndScrollStop(animated, (callback) => callback(), () => ({ matches: false }));
    expect(animated.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });

    const unsupported = { focus: vi.fn(), scrollIntoView: vi.fn() };
    focusAndScrollStop(unsupported, null, undefined);
    expect(unsupported.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
  });

  it("reports honest venue cost and research evidence badges", () => {
    expect(typeof stopState.venueCostLabel).toBe("function");
    expect(typeof stopState.researchStatusLabel).toBe("function");
    expect(stopState.venueCostLabel({ go: { c: "$18 taxi" } })).toBe("Cost varies");
    expect(stopState.venueCostLabel({ cost: "$35", go: { c: "$18 taxi" } })).toBe("Est. $35");
    expect(stopState.researchStatusLabel({ why: "Perfect for this group" })).toBe("Not verified");
    expect(stopState.researchStatusLabel({ w: "venue.example" })).toBe("Some evidence");
    expect(stopState.researchStatusLabel({ verification: "verified" })).toBe("Verified");
  });
});
