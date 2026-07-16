import { createClient } from "@supabase/supabase-js";

const options = { auth: { persistSession: false, autoRefreshToken: false } };

export function createAuthClient(env) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, options);
}

export function createAdminClient(env) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, options);
}
