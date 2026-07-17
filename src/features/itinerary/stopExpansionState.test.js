import { describe, expect, it, vi } from "vitest";
import {
  findAffectedStop,
  focusAndScrollStop,
  reconcileOpenStops,
  stopIdentity,
  toggleOpenStop,
} from "./stopExpansionState.js";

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
});
