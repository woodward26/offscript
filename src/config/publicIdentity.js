export const PUBLIC_BUSINESS_NAME = "Offscript";
export const PUBLIC_SUPPORT_EMAIL = "offscriptai@proton.me";

const LOCAL_PART = /^[A-Za-z0-9!$&'*+\-/=^_`{|}~.]+$/;
const DOMAIN_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/;

export function normalizePublicEmail(value) {
  const email = String(value || "").trim();
  if (!email || email.length > 254 || /[^\x21-\x7e]/.test(email)) return "";
  const separator = email.indexOf("@");
  if (separator <= 0 || separator !== email.lastIndexOf("@")) return "";
  const local = email.slice(0, separator);
  const domain = email.slice(separator + 1);
  if (
    local.length > 64
    || local.startsWith(".")
    || local.endsWith(".")
    || local.includes("..")
    || !LOCAL_PART.test(local)
  ) return "";
  const labels = domain.split(".");
  if (labels.length < 2 || labels.some((label) => label.length > 63 || !DOMAIN_LABEL.test(label))) return "";
  return email;
}

function encodeMailtoLocalPart(local) {
  return encodeURIComponent(local).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function formatMailtoHref(value) {
  const email = normalizePublicEmail(value);
  if (!email) return "";
  const separator = email.indexOf("@");
  return `mailto:${encodeMailtoLocalPart(email.slice(0, separator))}@${email.slice(separator + 1)}`;
}
