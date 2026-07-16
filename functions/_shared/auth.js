import { createAuthClient } from "./supabase.js";

export async function requireUser(request, env, clients = {}) {
  const value = request.headers.get("authorization") || "";
  const match = /^Bearer +(\S+)$/i.exec(value);
  if (!match) throw { status: 401, code: "AUTH_REQUIRED", message: "Sign in to continue." };
  const auth = clients.auth || createAuthClient(env);
  const { data, error } = await auth.auth.getUser(match[1]);
  if (error || !data.user) {
    throw { status: 401, code: "AUTH_INVALID", message: "Your sign-in link has expired. Sign in again." };
  }
  return {
    id: data.user.id,
    email: data.user.email || null,
    isAdmin: data.user.app_metadata?.role === "admin",
  };
}

export function requireAdmin(user) {
  if (!user?.isAdmin) {
    throw { status: 403, code: "ADMIN_REQUIRED", message: "Administrator access required." };
  }
  return user;
}
