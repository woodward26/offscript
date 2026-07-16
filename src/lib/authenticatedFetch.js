export async function authenticatedFetch(fetchImpl, session, url, init = {}) {
  if (!session?.access_token) {
    throw Object.assign(new Error("Sign in to continue."), { code: "AUTH_REQUIRED" });
  }

  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${session.access_token}`);
  const response = await fetchImpl(url, { ...init, headers });
  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw Object.assign(new Error(body.error?.message || "Request failed."), {
      code: body.error?.code || "REQUEST_FAILED",
      status: response.status,
    });
  }
  return body;
}
