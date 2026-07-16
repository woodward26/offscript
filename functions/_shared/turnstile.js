export async function verifyTurnstile(request, env, token, fetchImpl = fetch) {
  if (!env?.TURNSTILE_SECRET) {
    if (env?.OFFSCRIPT_ENV === "local" || env?.OFFSCRIPT_ENV === "test") return;
    throw {
      status: 503,
      code: "HUMAN_CHECK_UNAVAILABLE",
      message: "Human verification is temporarily unavailable.",
    };
  }
  if (!token) {
    throw { status: 403, code: "HUMAN_CHECK_REQUIRED", message: "Complete the human check and try again." };
  }
  const body = new URLSearchParams({
    secret: env.TURNSTILE_SECRET,
    response: token,
    remoteip: request.headers.get("cf-connecting-ip") || "",
  });
  let response;
  try {
    response = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
  } catch {
    throw { status: 502, code: "HUMAN_CHECK_UNAVAILABLE", message: "Human verification is temporarily unavailable." };
  }
  const result = await response.json().catch(() => ({ success: false }));
  if (!result.success) {
    throw { status: 403, code: "HUMAN_CHECK_FAILED", message: "Human check failed. Refresh it and try again." };
  }
}
