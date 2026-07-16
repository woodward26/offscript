// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/202607150002_admin_audit.sql", "utf8").toLowerCase();

describe("promotion administration migration", () => {
  it("rate-limits account and trusted-IP attempts atomically", () => {
    expect(sql).toContain("create table public.promotion_attempts");
    expect(sql).toContain("claim_promotion_attempt");
    expect(sql).toContain("pg_advisory_xact_lock");
    expect(sql).toContain("interval '1 hour'");
    expect(sql).toContain("p_ip_hash");
    expect(sql).toContain("v_account_count>=5 or v_ip_count>=5");
  });

  it("keeps the 25-account redemption and three-credit grant in one locked transaction", () => {
    expect(sql).toContain("create or replace function public.redeem_promotion");
    expect(sql).toMatch(/promotion_weeks[\s\S]+for update/);
    expect(sql).toContain("redemption_count>=v_week.redemption_limit");
    expect(sql).toContain("grant_units(p_user,'promotional',3");
    expect(sql).toContain("promotion_already_used");
  });

  it("rejects a validated code when rotation wins before the locked grant", () => {
    expect(sql).toContain("p_expected_revision integer");
    expect(sql).toMatch(
      /select \* into v_week from public\.promotion_weeks where week_start=p_week for update;[\s\S]+v_week\.revision<>p_expected_revision[\s\S]+raise exception 'promotion_invalid'[\s\S]+grant_units/,
    );
    expect(sql).toContain("redeem_promotion(uuid,date,timestamptz,integer)");
  });

  it("audits admin mutations inside their database functions", () => {
    expect(sql).toContain("create table public.admin_audit");
    expect(sql).toContain("rotate_promotion_week");
    expect(sql).toContain("set_promotion_active");
    expect(sql.match(/insert into public\.admin_audit/g)?.length).toBeGreaterThanOrEqual(2);
    expect(sql).toContain("revoke all on public.admin_audit");
  });
});
