import { describe, expect, it, vi } from "vitest";
import { requireAdmin, requireUser } from "./auth.js";

describe("requireUser", () => {
  it("rejects a missing bearer token", async () => {
    await expect(requireUser(new Request("https://offscript.test"), {}, {}))
      .rejects.toMatchObject({ status: 401, code: "AUTH_REQUIRED" });
  });

  it("normalizes a verified Supabase user", async () => {
    const auth = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: {
      id: "user-1", email: "friend@example.com", app_metadata: { role: "admin" },
    } }, error: null }) } };
    const request = new Request("https://offscript.test", { headers: { authorization: "Bearer token" } });
    await expect(requireUser(request, {}, { auth })).resolves.toEqual({
      id: "user-1", email: "friend@example.com", isAdmin: true,
    });
  });

  it("rejects an invalid Supabase token", async () => {
    const auth = { auth: { getUser: vi.fn().mockResolvedValue({
      data: { user: null },
      error: new Error("invalid token"),
    }) } };
    const request = new Request("https://offscript.test", {
      headers: { authorization: "Bearer invalid-token" },
    });

    await expect(requireUser(request, {}, { auth }))
      .rejects.toMatchObject({ status: 401, code: "AUTH_INVALID" });
  });

  it.each([
    "Bearer\ttoken",
    "Bearer token with-spaces",
    "Bearer token ",
    "Bearer  token\t",
  ])("rejects a bearer credential containing non-token whitespace: %j", async (authorization) => {
    const auth = { auth: { getUser: vi.fn() } };
    const request = { headers: { get: () => authorization } };

    await expect(requireUser(request, {}, { auth }))
      .rejects.toMatchObject({ status: 401, code: "AUTH_REQUIRED" });
    expect(auth.auth.getUser).not.toHaveBeenCalled();
  });
});

describe("requireAdmin", () => {
  it("rejects a non-administrator", () => {
    expect(() => requireAdmin({ id: "user-1", isAdmin: false }))
      .toThrow(expect.objectContaining({ status: 403, code: "ADMIN_REQUIRED" }));
  });

  it("returns a verified administrator", () => {
    const user = { id: "admin-1", isAdmin: true };

    expect(requireAdmin(user)).toBe(user);
  });
});
