import { z } from "zod";

const publicConfigSchema = z.object({
  VITE_SUPABASE_URL: z.string().url(),
  VITE_SUPABASE_ANON_KEY: z.string().min(1),
  VITE_TURNSTILE_SITE_KEY: z.string().default(""),
});

export function getPublicConfig(env = import.meta.env) {
  const parsed = publicConfigSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error("OffScript account services are not configured");
  }
  return {
    supabaseUrl: parsed.data.VITE_SUPABASE_URL,
    supabaseAnonKey: parsed.data.VITE_SUPABASE_ANON_KEY,
    turnstileSiteKey: parsed.data.VITE_TURNSTILE_SITE_KEY,
  };
}
