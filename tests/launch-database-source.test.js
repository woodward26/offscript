import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  "supabase/migrations/202607150001_launch_foundation.sql",
  "utf8",
);

function functionBody(name) {
  const match = sql.match(new RegExp(
    `create or replace function public\\.${name}\\b[\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$;`,
    "i",
  ));
  expect(match, `${name} should be defined`).not.toBeNull();
  return match[1];
}

describe("launch database migration", () => {
  it.each([
    "profiles", "credit_units", "credit_events", "trips", "planning_jobs",
    "purchases", "stripe_events", "promotion_weeks", "promotion_redemptions",
  ])("creates %s", (name) => {
    expect(sql).toMatch(new RegExp(`create table public\\.${name}\\b`, "i"));
  });

  it.each([
    "grant_initial_free_credit", "reserve_initial_job", "reserve_revision_job",
    "release_expired_jobs", "authorize_planning_call", "complete_planning_job", "release_planning_job",
    "grant_purchase_credits", "refund_purchase_credits", "redeem_promotion",
  ])("defines %s", (name) => {
    expect(sql).toMatch(new RegExp(`function public\\.${name}\\b`, "i"));
  });

  it("enables RLS on every private table", () => {
    expect((sql.match(/enable row level security/gi) || [])).toHaveLength(9);
  });

  it("qualifies initial reservation queries against the expires_at output", () => {
    expect(sql).toMatch(
      /from public\.planning_jobs as pj\s+where pj\.user_id=p_user and pj\.status='reserved'/i,
    );
    expect(sql).toMatch(
      /select cu\.id into v_credit from public\.credit_units as cu\s+where cu\.user_id=p_user and cu\.status='available' and \(cu\.expires_at is null or cu\.expires_at>now\(\)\)\s+order by case cu\.class when 'promotional' then 0 when 'free' then 1 else 2 end, cu\.expires_at nulls last, cu\.created_at/i,
    );
  });

  it("qualifies the atomic revision decrement against the table", () => {
    expect(sql).toMatch(
      /update public\.trips as t set snapshot=p_snapshot,revisions_remaining=t\.revisions_remaining-1,updated_at=now\(\)\s+where t\.id=v_job\.trip_id and t\.owner_id=p_user and t\.revisions_remaining>0 and t\.revision_deadline>now\(\) returning \* into v_trip/i,
    );
    expect(sql).toMatch(
      /t\.revision_deadline<=now\(\)[\s\S]*?raise exception 'revision_expired'/i,
    );
  });

  it("grants release_expired_jobs to the service role", () => {
    expect(sql).toMatch(
      /grant execute on function public\.release_expired_jobs\(uuid\) to service_role;/i,
    );
  });

  it("locks purchase credits deterministically before the refund status decision", () => {
    expect(sql).toMatch(
      /select \* into v_purchase from public\.purchases where checkout_session_id=p_session for update;[\s\S]*?perform 1 from public\.credit_units as cu\s+where cu\.user_id=v_purchase\.user_id and cu\.source_type='stripe_checkout' and cu\.source_id=p_session\s+order by cu\.id for update;[\s\S]*?select count\(\*\) into v_used/i,
    );
  });

  it("deduplicates a refund event before locking or mutating its purchase", () => {
    expect(sql).toMatch(
      /function public\.refund_purchase_credits\(p_event text,p_session text\)[\s\S]*?insert into public\.stripe_events\(event_id,event_type,status\) values\(p_event,'charge\.refunded','processing'\) on conflict do nothing;\s+if not found then return 'duplicate'; end if;\s+select \* into v_purchase from public\.purchases where checkout_session_id=p_session for update;/i,
    );
  });

  it("short-circuits a different refund event for an already-refunded purchase", () => {
    expect(sql).toMatch(
      /if v_purchase\.status='refunded' then\s+update public\.stripe_events set status='processed',processed_at=now\(\) where event_id=p_event;\s+return 'refunded';\s+end if;[\s\S]*?insert into public\.credit_events/i,
    );
  });

  it("refunds every available unit before routing a mixed-use package to review", () => {
    expect(sql).toMatch(
      /with refunded_credits as \(\s+update public\.credit_units as cu set status='refunded',updated_at=now\(\)\s+where cu\.user_id=v_purchase\.user_id and cu\.source_type='stripe_checkout' and cu\.source_id=p_session and cu\.status='available'\s+returning cu\.id,cu\.user_id\s+\)\s+insert into public\.credit_events\(credit_id,user_id,action,reference_id\)\s+select id,user_id,'refund',p_event from refunded_credits;[\s\S]*?if v_used>0 then\s+update public\.purchases set status='review' where checkout_session_id=p_session;/i,
    );
  });

  it("marks an all-available package refunded without changing used credit states", () => {
    expect(sql).toMatch(
      /select count\(\*\) into v_used from public\.credit_units as cu where cu\.user_id=v_purchase\.user_id and cu\.source_type='stripe_checkout' and cu\.source_id=p_session and cu\.status in \('reserved','consumed'\);/i,
    );
    expect(sql).toMatch(
      /if v_used>0 then[\s\S]*?return 'review';\s+end if;[\s\S]*?update public\.purchases set status='refunded',refunded_at=now\(\) where checkout_session_id=p_session;/i,
    );
  });

  it("persists exact Stripe reconciliation identifiers through the grant RPC", () => {
    expect(sql).toMatch(/payment_intent_id text not null unique/i);
    expect(sql).toMatch(/stripe_customer_id text not null/i);
    expect(sql).toMatch(/stripe_price_id text not null/i);
    expect(sql).toMatch(
      /grant_purchase_credits\(\s*p_event text,p_session text,p_user uuid,p_payment text,p_customer text,p_price text,p_package text,p_quantity integer,p_amount integer/i,
    );
    expect(sql).toMatch(
      /insert into public\.purchases\(checkout_session_id,user_id,payment_intent_id,stripe_customer_id,stripe_price_id,package_key,quantity,amount_total,currency,status\)\s+values\(p_session,p_user,p_payment,p_customer,p_price,p_package,p_quantity,p_amount,'usd','paid'\)/i,
    );
    expect(sql).toMatch(/grant_purchase_credits\(text,text,uuid,text,text,text,text,integer,integer\) to service_role/i);
  });

  it("locks and rejects an expired promotional credit at initial completion", () => {
    expect(sql).toMatch(
      /if v_job\.kind='initial' then\s+select \* into v_credit from public\.credit_units as cu\s+where cu\.id=v_job\.credit_id for update;[\s\S]*?if v_credit\.class='promotional' and v_credit\.expires_at<=now\(\) then raise exception 'credit_expired'; end if;/i,
    );
  });

  it("routes manual and expiry releases through one guarded credit transition", () => {
    expect(functionBody("release_planning_job")).toMatch(
      /perform public\.release_reserved_credit\(p_user,v_job\.credit_id,p_job\);/i,
    );
    expect(functionBody("release_expired_jobs")).toMatch(
      /perform public\.release_reserved_credit\(p_user,r\.credit_id,r\.id\);/i,
    );
    expect(functionBody("release_reserved_credit")).toMatch(
      /where cu\.id=p_credit and cu\.user_id=p_user and cu\.status='reserved' and cu\.reservation_id=p_job\s+for update;/i,
    );
  });

  it("keeps purchase-before-credit lock ordering when releasing Stripe credits", () => {
    expect(functionBody("release_reserved_credit")).toMatch(
      /if v_credit\.source_type='stripe_checkout' then\s+select p\.status into v_purchase_status from public\.purchases as p\s+where p\.user_id=p_user and p\.checkout_session_id=v_credit\.source_id\s+for update;\s+end if;[\s\S]*?select \* into v_credit from public\.credit_units as cu[\s\S]*?for update;/i,
    );
  });

  it("returns a released paid credit to available while its purchase remains paid", () => {
    expect(functionBody("release_reserved_credit")).toMatch(
      /when v_credit\.source_type='stripe_checkout' and v_purchase_status in \('review','refunded'\) then 'refunded'::public\.credit_status[\s\S]*?else 'available'::public\.credit_status\s+end/i,
    );
  });

  it("refunds a released Stripe credit when its exact source purchase is under refund review", () => {
    const body = functionBody("release_reserved_credit");
    expect(body).toMatch(
      /where p\.user_id=p_user and p\.checkout_session_id=v_credit\.source_id\s+for update;/i,
    );
    expect(body).toMatch(
      /when v_credit\.source_type='stripe_checkout' and v_purchase_status in \('review','refunded'\) then 'refunded'::public\.credit_status/i,
    );
    expect(body).toMatch(
      /case when v_status='refunded' then 'refund' when v_status='expired' then 'expire' else 'release' end/i,
    );
  });

  it("retains promotional expiry semantics without consulting an unrelated purchase", () => {
    const body = functionBody("release_reserved_credit");
    expect(body).toMatch(
      /if v_credit\.source_type='stripe_checkout' then[\s\S]*?select p\.status[\s\S]*?end if;/i,
    );
    expect(body).toMatch(
      /when v_credit\.expires_at is not null and v_credit\.expires_at<=now\(\) then 'expired'::public\.credit_status/i,
    );
  });
});
