function stopFingerprint(stop = {}) {
  return [stop.name, stop.area, stop.type]
    .map((value) => String(value || "").trim().toLocaleLowerCase())
    .join("|");
}

function occurrenceAt(stops, index, fingerprint) {
  let occurrence = 0;
  for (let cursor = 0; cursor < index; cursor += 1) {
    if (stopFingerprint(stops[cursor]) === fingerprint) occurrence += 1;
  }
  return occurrence;
}

export function stopIdentity(stop, stops = [], index = 0) {
  if (stop?.id != null && String(stop.id).trim()) return `id:${String(stop.id).trim()}`;
  const fingerprint = stopFingerprint(stop);
  return `stop:${fingerprint}:${occurrenceAt(stops, index, fingerprint)}`;
}

export function toggleOpenStop(current, dayIndex, stopIndex) {
  return {
    ...current,
    [dayIndex]: current[dayIndex] === stopIndex ? null : stopIndex,
  };
}

function sameOpenState(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((key) => (a[key] ?? null) === (b[key] ?? null));
}

export function reconcileOpenStops(current, previousDays = [], nextDays = []) {
  const next = {};
  Object.entries(current).forEach(([dayKey, openIndex]) => {
    const dayIndex = Number(dayKey);
    if (!Number.isInteger(openIndex)) {
      next[dayIndex] = null;
      return;
    }
    const previousDay = previousDays[dayIndex];
    const previousStops = previousDay?.stops || [];
    const nextDayIndex = previousDay?.id != null && String(previousDay.id).trim()
      ? nextDays.findIndex((day) => day?.id === previousDay.id)
      : previousDay?.date
        ? nextDays.findIndex((day) => day?.date === previousDay.date)
        : previousDay?.theme
          ? nextDays.findIndex((day) => day?.theme === previousDay.theme)
          : (nextDays[dayIndex] ? dayIndex : -1);
    if (nextDayIndex < 0) {
      next[dayIndex] = null;
      return;
    }
    const nextStops = nextDays[nextDayIndex]?.stops || [];
    const previousStop = previousStops[openIndex];
    if (!previousStop) {
      next[nextDayIndex] = null;
      return;
    }
    const identity = stopIdentity(previousStop, previousStops, openIndex);
    const matchedIndex = nextStops.findIndex((candidate, index) => (
      stopIdentity(candidate, nextStops, index) === identity
    ));
    next[nextDayIndex] = matchedIndex >= 0 ? matchedIndex : null;
  });
  return sameOpenState(current, next) ? current : next;
}

export function findAffectedStop(days = [], affected = {}) {
  const context = typeof affected === "string" ? { name: affected } : affected || {};
  const name = String(context.name || "");
  const stopId = context.stopId == null ? "" : String(context.stopId);
  if (stopId) {
    for (let dayIndex = 0; dayIndex < days.length; dayIndex += 1) {
      const stopIndex = (days[dayIndex]?.stops || []).findIndex((stop) => String(stop?.id ?? "") === stopId);
      if (stopIndex >= 0) return { dayIndex, stopIndex };
    }
  }
  const explicitDay = Number.isInteger(context.dayIndex) ? context.dayIndex : -1;
  const explicitStop = Number.isInteger(context.stopIndex) ? context.stopIndex : -1;
  if (explicitDay >= 0 && explicitStop >= 0) {
    const candidate = days[explicitDay]?.stops?.[explicitStop];
    if (candidate && (!name || candidate.name === name)) {
      return { dayIndex: explicitDay, stopIndex: explicitStop };
    }
  }

  const contextualDay = days.findIndex((day, dayIndex) => {
    if (explicitDay >= 0) return dayIndex === explicitDay;
    return context.date && day.date === context.date;
  });
  if (contextualDay >= 0) {
    const stopIndex = (days[contextualDay].stops || []).findIndex((stop) => stop.name === name);
    if (stopIndex >= 0) return { dayIndex: contextualDay, stopIndex };
  }

  for (let dayIndex = 0; dayIndex < days.length; dayIndex += 1) {
    const stopIndex = (days[dayIndex]?.stops || []).findIndex((stop) => stop.name === name);
    if (stopIndex >= 0) return { dayIndex, stopIndex };
  }
  return null;
}

export function focusAndScrollStop(element, scheduler = globalThis.requestAnimationFrame) {
  if (!element) return false;
  const reveal = () => {
    element.focus?.({ preventScroll: true });
    element.scrollIntoView?.({ behavior: "smooth", block: "center" });
  };
  if (typeof scheduler === "function") scheduler(reveal);
  else reveal();
  return true;
}
