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

function explicitStopId(stop) {
  return stop?.id == null ? "" : String(stop.id).trim();
}

function duplicateIdOccurrence(stops, index, id, fingerprint) {
  let occurrence = 0;
  for (let cursor = 0; cursor < index; cursor += 1) {
    if (
      explicitStopId(stops[cursor]) === id
      && stopFingerprint(stops[cursor]) === fingerprint
    ) occurrence += 1;
  }
  return occurrence;
}

export function stopIdentity(stop, stops = [], index = 0) {
  const id = explicitStopId(stop);
  if (id) {
    const duplicates = stops.filter((candidate) => explicitStopId(candidate) === id);
    if (duplicates.length <= 1) return `id:${id}`;
    const fingerprint = stopFingerprint(stop);
    return `id:${id}:${fingerprint}:${duplicateIdOccurrence(stops, index, id, fingerprint)}`;
  }
  const fingerprint = stopFingerprint(stop);
  return `stop:${fingerprint}:${occurrenceAt(stops, index, fingerprint)}`;
}

function dayLabel(day = {}) {
  return [day.date, day.theme]
    .map((value) => String(value || "").trim().toLocaleLowerCase())
    .join("|");
}

function dayContentFingerprint(day = {}) {
  return (day.stops || [])
    .map((candidate) => `${explicitStopId(candidate)}:${stopFingerprint(candidate)}`)
    .sort()
    .join(";");
}

function dayIdentity(day, days = [], index = 0) {
  const id = day?.id == null ? "" : String(day.id).trim();
  const label = id ? `id:${id}` : `day:${dayLabel(day)}`;
  const matching = days.filter((candidate) => {
    const candidateId = candidate?.id == null ? "" : String(candidate.id).trim();
    return id ? candidateId === id : !candidateId && dayLabel(candidate) === dayLabel(day);
  });
  if (matching.length <= 1) return label;
  const content = dayContentFingerprint(day);
  let occurrence = 0;
  for (let cursor = 0; cursor < index; cursor += 1) {
    const candidate = days[cursor];
    const candidateId = candidate?.id == null ? "" : String(candidate.id).trim();
    const sameLabel = id ? candidateId === id : !candidateId && dayLabel(candidate) === dayLabel(day);
    if (sameLabel && dayContentFingerprint(candidate) === content) occurrence += 1;
  }
  return `${label}:${content}:${occurrence}`;
}

export function stopDomId(stop, stops, stopIndex, day, days, dayIndex) {
  const context = encodeURIComponent(dayIdentity(day, days, dayIndex));
  const identity = encodeURIComponent(stopIdentity(stop, stops, stopIndex));
  return `stop-${context}-${identity}`;
}

export function moveStopWithinDay(day, stopIndex, direction) {
  const targetIndex = stopIndex + direction;
  const stops = day?.stops || [];
  if (
    !Number.isInteger(stopIndex)
    || !Number.isInteger(targetIndex)
    || stopIndex < 0
    || targetIndex < 0
    || stopIndex >= stops.length
    || targetIndex >= stops.length
  ) return day;

  const source = stops[stopIndex];
  const target = stops[targetIndex];
  const sourceInTargetSlot = { ...source, time: target.time, go: undefined };
  const targetInSourceSlot = { ...target, time: source.time, go: undefined };
  return {
    ...day,
    stops: stops.map((candidate, index) => (
      index === stopIndex
        ? targetInSourceSlot
        : index === targetIndex
          ? sourceInTargetSlot
          : candidate
    )),
    edited: true,
  };
}

export function venueCostLabel(stop = {}) {
  const value = [stop.venueCost, stop.estimatedCost, stop.cost, stop.price]
    .find((candidate) => candidate != null && String(candidate).trim());
  return value ? `Est. ${String(value).trim()}` : "Cost varies";
}

export function researchStatusLabel(stop = {}) {
  const state = String(
    stop.verification
      ?? stop.verificationStatus
      ?? stop.researchStatus
      ?? stop.research?.verification
      ?? "",
  ).trim().toLocaleLowerCase();
  if (
    stop.verified === true
    || stop.research?.verified === true
    || ["verified", "confirmed"].includes(state)
  ) return "Verified";
  const hasSources = Array.isArray(stop.sources) && stop.sources.length > 0;
  const hasEvidence = stop.evidence != null && String(stop.evidence).trim();
  const hasResearchEvidence = stop.research?.evidence != null
    && String(stop.research.evidence).trim();
  if (
    hasSources
    || hasEvidence
    || hasResearchEvidence
    || (stop.w != null && String(stop.w).trim())
    || ["partial", "some evidence", "researched"].includes(state)
  ) return "Some evidence";
  return "Not verified";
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
  const previousIndexes = Object.entries(current)
    .filter(([, openIndex]) => Number.isInteger(openIndex))
    .map(([dayKey]) => Number(dayKey))
    .filter((dayIndex) => previousDays[dayIndex]);

  const daysCouldMatch = (previousDay, nextDay) => {
    const previousId = previousDay?.id == null ? "" : String(previousDay.id).trim();
    const nextId = nextDay?.id == null ? "" : String(nextDay.id).trim();
    if (previousId || nextId) return Boolean(previousId && nextId && previousId === nextId);
    const previousDate = String(previousDay?.date || "").trim().toLocaleLowerCase();
    const nextDate = String(nextDay?.date || "").trim().toLocaleLowerCase();
    if (previousDate || nextDate) {
      return Boolean(previousDate && nextDate && previousDate === nextDate);
    }
    const previousTheme = String(previousDay?.theme || "").trim().toLocaleLowerCase();
    const nextTheme = String(nextDay?.theme || "").trim().toLocaleLowerCase();
    if (previousTheme || nextTheme) {
      return Boolean(previousTheme && nextTheme && previousTheme === nextTheme);
    }
    return true;
  };

  const edges = [];
  nextDays.forEach((nextDay, nextDayIndex) => {
    const nextStops = nextDay?.stops || [];
    previousIndexes
      .filter((previousIndex) => daysCouldMatch(previousDays[previousIndex], nextDay))
      .forEach((previousIndex) => {
        const previousStops = previousDays[previousIndex]?.stops || [];
        const openIndex = current[previousIndex];
        const previousStop = previousStops[openIndex];
        const identity = previousStop
          ? stopIdentity(previousStop, previousStops, openIndex)
          : "";
        const matchedIndex = nextStops.findIndex((candidate, index) => (
          stopIdentity(candidate, nextStops, index) === identity
        ));
        const sameObject = previousDays[previousIndex] === nextDay;
        const sameTheme = String(previousDays[previousIndex]?.theme || "").trim().toLocaleLowerCase()
          === String(nextDay?.theme || "").trim().toLocaleLowerCase();
        edges.push({ previousIndex, nextDayIndex, matchedIndex, sameObject, sameTheme });
      });
  });

  edges.sort((a, b) => (
    Number(b.matchedIndex >= 0) - Number(a.matchedIndex >= 0)
    || Number(b.sameObject) - Number(a.sameObject)
    || Number(b.sameTheme) - Number(a.sameTheme)
    || Math.abs(a.previousIndex - a.nextDayIndex) - Math.abs(b.previousIndex - b.nextDayIndex)
    || a.previousIndex - b.previousIndex
    || a.nextDayIndex - b.nextDayIndex
  ));

  const usedPrevious = new Set();
  const usedNext = new Set();
  edges.forEach((edge) => {
    if (usedPrevious.has(edge.previousIndex) || usedNext.has(edge.nextDayIndex)) return;
    usedPrevious.add(edge.previousIndex);
    usedNext.add(edge.nextDayIndex);
    next[edge.nextDayIndex] = edge.matchedIndex >= 0 ? edge.matchedIndex : null;
  });
  return sameOpenState(current, next) ? current : next;
}

export function findAffectedStop(days = [], affected = {}) {
  const context = typeof affected === "string" ? { name: affected } : affected || {};
  const name = String(context.name || "");
  const stopId = context.stopId == null ? "" : String(context.stopId);
  const explicitDay = Number.isInteger(context.dayIndex) ? context.dayIndex : -1;
  const explicitStop = Number.isInteger(context.stopIndex) ? context.stopIndex : -1;
  if (stopId) {
    const idMatches = [];
    for (let dayIndex = 0; dayIndex < days.length; dayIndex += 1) {
      (days[dayIndex]?.stops || []).forEach((stop, stopIndex) => {
        if (String(stop?.id ?? "") === stopId) idMatches.push({ dayIndex, stopIndex, stop });
      });
    }
    if (idMatches.length === 1) {
      const { dayIndex, stopIndex } = idMatches[0];
      return { dayIndex, stopIndex };
    }
    if (idMatches.length > 1) {
      const contextualMatches = idMatches.filter((match) => (
        (explicitDay < 0 || match.dayIndex === explicitDay)
        && (explicitStop < 0 || match.stopIndex === explicitStop)
        && (!context.date || days[match.dayIndex]?.date === context.date)
        && (!name || match.stop?.name === name)
      ));
      if (contextualMatches.length === 1) {
        const selected = contextualMatches[0];
        return { dayIndex: selected.dayIndex, stopIndex: selected.stopIndex };
      }
    }
    return null;
  }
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
    const matches = (days[contextualDay].stops || [])
      .map((stop, stopIndex) => ({ stop, stopIndex }))
      .filter(({ stop }) => stop.name === name);
    if (matches.length > 0 && (!stopId || matches.length === 1)) {
      return { dayIndex: contextualDay, stopIndex: matches[0].stopIndex };
    }
  }

  if (stopId) return null;

  for (let dayIndex = 0; dayIndex < days.length; dayIndex += 1) {
    const stopIndex = (days[dayIndex]?.stops || []).findIndex((stop) => stop.name === name);
    if (stopIndex >= 0) return { dayIndex, stopIndex };
  }
  return null;
}

export function focusAndScrollStop(
  element,
  scheduler = globalThis.requestAnimationFrame,
  matchMedia = globalThis.matchMedia,
  { suppressScroll = false } = {},
) {
  if (!element) return false;
  const reveal = () => {
    let reducedMotion = false;
    try {
      reducedMotion = typeof matchMedia === "function"
        && Boolean(matchMedia("(prefers-reduced-motion: reduce)")?.matches);
    } catch {
      reducedMotion = false;
    }
    element.focus?.({ preventScroll: true });
    if (!suppressScroll) {
      element.scrollIntoView?.({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
    }
  };
  if (typeof scheduler === "function") scheduler(reveal);
  else reveal();
  return true;
}
