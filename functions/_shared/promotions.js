const easternFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
});
const offsetFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  timeZoneName: "shortOffset",
});
const weekday = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const codePattern = /^OS-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const encoder = new TextEncoder();

function localParts(date) {
  return Object.fromEntries(easternFormatter.formatToParts(date)
    .filter((part) => part.type !== "literal")
    .map((part) => [part.type, part.value]));
}

function addUtcDays(dateText, days) {
  const [year, month, day] = dateText.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function easternWeekKey(date = new Date()) {
  const parts = localParts(date);
  const localDate = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  const daysSinceMonday = (weekday[parts.weekday] + 6) % 7;
  localDate.setUTCDate(localDate.getUTCDate() - daysSinceMonday);
  return localDate.toISOString().slice(0, 10);
}

export function easternWeekExpiresAt(weekKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekKey)) throw new Error("PROMO_WEEK_FORMAT");
  const nextMonday = addUtcDays(weekKey, 7);
  const noon = new Date(`${nextMonday}T12:00:00.000Z`);
  const offsetName = offsetFormatter.formatToParts(noon).find((part) => part.type === "timeZoneName")?.value || "";
  const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(offsetName);
  if (!match) throw new Error("PROMO_TIMEZONE_UNAVAILABLE");
  const direction = match[1] === "+" ? 1 : -1;
  const offsetMinutes = direction * (Number(match[2]) * 60 + Number(match[3] || 0));
  return new Date(`${nextMonday}T00:00:00.000Z`).getTime() - offsetMinutes * 60_000;
}

async function hmacBytes(secret, value) {
  if (String(secret).length < 32) throw new Error("PROMO_SECRET_TOO_SHORT");
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

export async function derivePromoCode(secret, weekKey, revision) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(weekKey)) || !Number.isInteger(revision) || revision < 0) {
    throw new Error("PROMO_DERIVATION_INPUT");
  }
  const bytes = await hmacBytes(secret, `${weekKey}:${revision}`);
  const characters = Array.from(bytes.slice(0, 8), (byte) => alphabet[byte % alphabet.length]).join("");
  return `OS-${characters.slice(0, 4)}-${characters.slice(4)}`;
}

export async function hashPromotionIp(secret, ip) {
  if (!ip || ip.length > 64 || ip.includes(",")) throw new Error("PROMO_CLIENT_IP_UNAVAILABLE");
  const bytes = await hmacBytes(secret, `offscript-promotion-ip:${ip}`);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function normalizePromoCode(value) {
  return String(value || "").trim().toUpperCase();
}

export function isPromoCode(value) {
  return codePattern.test(String(value));
}

export function safeCodeEqual(left, right) {
  if (!isPromoCode(left) || !isPromoCode(right)) throw new Error("PROMO_CODE_FORMAT");
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

export function trustedClientIp(request, env) {
  const ip = request.headers.get("cf-connecting-ip")?.trim() || "";
  if (ip && ip.length <= 64 && !ip.includes(",")) return ip;
  if (env?.OFFSCRIPT_ENV === "local") return "127.0.0.1";
  throw new Error("PROMO_CLIENT_IP_UNAVAILABLE");
}

export function requirePromotionSecrets(env, { includeIp = true } = {}) {
  const codeSecret = String(env?.PROMO_CODE_SECRET || "");
  if (codeSecret.length < 32) {
    throw new Error("PROMO_CONFIGURATION_INVALID");
  }
  return { codeSecret, ipSecret: includeIp ? codeSecret : "" };
}
