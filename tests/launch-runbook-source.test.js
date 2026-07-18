import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(path, "utf8");

describe("Release 1 launch operations contract", () => {
  it.each([
    "Supabase migration",
    "Stripe sandbox",
    "Webhook replay",
    "Promotion cap",
    "Turnstile",
    "Custom domain",
    "Rollback",
  ])("documents %s", (item) => {
    expect(read("docs/operations/release-1-launch-runbook.md")).toContain(item);
  });

  it("ships both launch flags disabled and without secret values", () => {
    const wrangler = read("wrangler.toml");
    expect(wrangler).toMatch(/\[vars\][\s\S]*LAUNCH_BILLING_ENABLED\s*=\s*"false"/);
    expect(wrangler).toMatch(/\[vars\][\s\S]*LAUNCH_PROMOTIONS_ENABLED\s*=\s*"false"/);
    expect(wrangler).not.toMatch(/(?:SECRET|SERVICE_ROLE|API_KEY)\s*=/);
  });

  it("documents the exact opt-in DEV diagnostics URL", () => {
    const readme = read("README.md");
    expect(readme).toContain("?t=DEV");
    expect(readme).not.toContain("Enter trip code `DEV`");
  });

  it("documents ordered services, exact migrations, provider status, and independent rollback flags", () => {
    const runbook = read("docs/operations/release-1-launch-runbook.md");
    const readme = read("README.md");
    for (const item of [
      "202607150001_launch_foundation.sql",
      "202607150002_admin_audit.sql",
      "checkout.session.completed",
      "charge.refunded",
      "LAUNCH_BILLING_ENABLED",
      "LAUNCH_PROMOTIONS_ENABLED",
      "offscriptai@proton.me",
      "qualified legal review",
      "DeepSeek",
      "Release 2",
    ]) expect(runbook).toContain(item);
    expect(readme).toContain("docs/operations/release-1-launch-runbook.md");
    expect(readme).toContain("DeepSeek");
    expect(readme).toContain("Release 2");
    expect(readme).toMatch(/Cloudflare Pages[\s\S]*Vercel is not part of Release 1/);

    const foundationMigration = runbook.indexOf("202607150001_launch_foundation.sql");
    const auditMigration = runbook.indexOf("202607150002_admin_audit.sql");
    expect(foundationMigration).toBeGreaterThanOrEqual(0);
    expect(auditMigration).toBeGreaterThan(foundationMigration);
    expect(runbook).toContain(
      "The billing rollout flag blocks new Checkout creation only. Keep the webhook reachable",
    );
    expect(runbook).toMatch(
      /set `LAUNCH_BILLING_ENABLED=false`[\s\S]*`LAUNCH_PROMOTIONS_ENABLED=false`/,
    );
  });
});
