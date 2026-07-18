import { apiError } from "./http.js";

export function launchGateError(env, { flag, code, message }) {
  if (env?.[flag] === "true") return null;
  return apiError(code, message, 503);
}
