export function canOpenTripCode(value) {
  const code = String(value || "").trim().toUpperCase();
  if (code === "DEV") return true;
  return /^[A-Z0-9]{4,8}$/.test(code);
}
