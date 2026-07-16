import { createClient } from "@supabase/supabase-js";
import { getPublicConfig } from "./publicConfig.js";

let singleton;

export function getSupabaseClient() {
  if (!singleton) {
    const config = getPublicConfig();
    singleton = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return singleton;
}
