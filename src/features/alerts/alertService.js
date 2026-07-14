const cleanCode = (code) =>
  String(code || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);

export const alertDismissalKey = (code, at) =>
  `offscript:alert-dismissed:${cleanCode(code)}:${Number(at)}`;

export async function loadTripAlert(code, fetchImpl = fetch) {
  const safeCode = cleanCode(code);
  if (!safeCode) return null;

  try {
    const response = await fetchImpl(`/api/alert/${safeCode}`);
    if (!response.ok) return null;

    const value = await response.json();
    if (
      !value ||
      !Number.isFinite(value.at) ||
      !Array.isArray(value.changed) ||
      !value.changed.length
    ) {
      return null;
    }

    const changed = value.changed
      .filter(
        (item) =>
          item &&
          typeof item.name === "string" &&
          item.name.trim() &&
          typeof item.note === "string" &&
          item.note.trim(),
      )
      .map((item) => ({ name: item.name.trim(), note: item.note.trim() }));

    return changed.length ? { at: value.at, changed } : null;
  } catch {
    // Alerts are an enhancement; offline or malformed responses must not block a trip.
    return null;
  }
}
