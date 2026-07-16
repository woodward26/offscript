export function matchingRevisionMetadata(tripId, activeTrip) {
  if (!tripId || activeTrip?.id !== tripId) return null;
  return {
    revisionsRemaining: activeTrip.revisionsRemaining,
    revisionDeadline: activeTrip.revisionDeadline,
  };
}

export function beginPlanningOperation(guard) {
  if (guard.current) return false;
  guard.current = true;
  return true;
}

export function endPlanningOperation(guard) {
  guard.current = false;
}

export function revisionIsEligible({
  tripId,
  revisionsRemaining,
  revisionDeadline,
}, now = Date.now()) {
  if (!tripId || !(revisionsRemaining > 0)) return false;
  const deadline = Date.parse(revisionDeadline);
  return Number.isFinite(deadline) && deadline > now;
}

export function planningMutationIsLocked(...guards) {
  return guards.some((guard) => Boolean(guard?.current));
}

export function planningSessionIdentity(session) {
  return session?.user?.id || session?.access_token || null;
}

export function planningSessionIsCurrent(identity, session) {
  return Boolean(identity) && planningSessionIdentity(session) === identity;
}
