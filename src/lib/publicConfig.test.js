import { describe, expect, it } from "vitest";
import { getPublicConfig } from "./publicConfig.js";

describe("getPublicConfig", () => {
  it("returns only browser-safe values", () => {
    expect(getPublicConfig({
      VITE_SUPABASE_URL: "https://project.supabase.co",
      VITE_SUPABASE_ANON_KEY: "anon-public-key",
      VITE_TURNSTILE_SITE_KEY: "site-public-key",
      STRIPE_SECRET_KEY: "must-not-pass-through",
    })).toEqual({
      supabaseUrl: "https://project.supabase.co",
      supabaseAnonKey: "anon-public-key",
      turnstileSiteKey: "site-public-key",
    });
  });

  it("rejects missing Supabase configuration", () => {
    expect(() => getPublicConfig({})).toThrow("OffScript account services are not configured");
  });
});
