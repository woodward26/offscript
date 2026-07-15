# OffScript Release 1 Launch Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a secure production foundation with magic-link accounts, one free trip, paid credit packs, weekly friends-and-family codes, bounded planning jobs, interactive itinerary stop cards, installable app icons, and launch safeguards.

**Architecture:** Keep React on Cloudflare Pages and Pages Functions as the only trusted browser-facing API. Supabase Auth verifies email identities and Supabase Postgres performs atomic credit, planning-job, payment, promotion, and private-trip transactions; Stripe Checkout grants credits only through signed webhooks. The existing Anthropic-compatible planner remains temporarily behind the new planning-job boundary so Release 2 can replace it with DeepSeek and evidence adapters without changing billing or entitlement interfaces.

**Tech Stack:** React 18, Vite 5, Vitest 2, Cloudflare Pages Functions, Supabase Auth/Postgres, Stripe Checkout, Zod, Sharp, Tailwind CDN, Web Crypto.

## Global Constraints

- New verified accounts receive exactly one non-expiring free trip credit.
- Paid packages are exactly 1 trip for $4.99, 3 trips for $11.99, and 10 trips for $29.99.
- Paid credits never expire.
- Each completed trip includes exactly two successful AI revisions within seven days.
- Weekly promotion codes use America/New_York weeks, allow at most 25 verified accounts, grant 3 trips, and expire granted promotional credits after 90 days.
- Stripe Checkout must use dynamic eligible payment methods so cards, Apple Pay, Google Pay, and Link can appear; PayPal is excluded.
- The browser must never receive Supabase service-role, Stripe secret, Stripe webhook, promotion derivation, Turnstile secret, or AI provider keys.
- Private APIs return `Cache-Control: no-store` and must never enter the service-worker cache.
- Existing `alert:CODE`, public shared-trip, voting, offline-shell, and DEV-mode behavior must remain functional.
- Only itinerary stop cards receive card-level accordion interaction.
- Every implementation task follows red-green-refactor, ends with focused tests, and creates one intentional commit.
- Run all Windows package scripts through `npm.cmd`.

---

## File and Interface Map

### New database and configuration files

- `supabase/migrations/202607150001_launch_foundation.sql`: tables, constraints, RLS, and atomic RPC functions.
- `supabase/migrations/202607150002_admin_audit.sql`: immutable administrator-action audit records.
- `.env.example`: public Vite configuration names with empty values.
- `.dev.vars.example`: server secret names with empty values.
- `src/lib/publicConfig.js`: validate browser-safe environment configuration.

### New server modules and routes

- `functions/_shared/http.js`: JSON/no-store responses and request parsing.
- `functions/_shared/supabase.js`: authenticated and service-role Supabase clients.
- `functions/_shared/auth.js`: Bearer-token validation and administrator checks.
- `functions/_shared/account.js`: normalized balance and account-summary reads.
- `functions/_shared/planning.js`: planning-job schemas and RPC orchestration.
- `functions/_shared/stripe.js`: Stripe client and package allow-list.
- `functions/_shared/promotions.js`: Eastern week calculation and HMAC code derivation.
- `functions/api/account/me.js`: authenticated account summary and first-free-credit grant.
- `functions/api/planning/jobs/index.js`: create initial or revision planning job.
- `functions/api/planning/jobs/[id].js`: complete or release a planning job.
- `functions/api/checkout/session.js`: create an allow-listed Checkout Session.
- `functions/api/stripe/webhook.js`: signed, idempotent credit fulfillment and refund ingestion.
- `functions/api/promotions/redeem.js`: redeem current weekly code.
- `functions/api/admin/promotions/current.js`: read the active code and metrics.
- `functions/api/admin/promotions/rotate.js`: emergency-rotate the code.
- `functions/api/admin/promotions/disable.js`: enable or disable the current code.

### New frontend modules

- `src/lib/supabaseClient.js`: browser Supabase singleton.
- `src/lib/authenticatedFetch.js`: attach access token and normalize API failures.
- `src/features/auth/AuthProvider.jsx`: session, account, sign-in, sign-out, and refresh state.
- `src/features/auth/MagicLinkDialog.jsx`: magic-link request dialog.
- `src/features/auth/AccountMenu.jsx`: credit balance and account actions.
- `src/features/security/TurnstileWidget.jsx`: reusable Cloudflare Turnstile token control.
- `src/features/billing/PricingPanel.jsx`: approved packages and Checkout launch.
- `src/features/billing/planningJobs.js`: initial/revision job client.
- `src/features/promotions/PromoRedeemer.jsx`: weekly-code redemption.
- `src/features/promotions/AdminPromoPanel.jsx`: private weekly-code controls.
- `src/features/itinerary/ExpandableStopCard.jsx`: accessible controlled accordion shell.

### Package, visual, offline, and legal files

- `public/icon-master.svg`: vector icon source.
- `public/icon-192.png`, `public/icon-512.png`, `public/apple-touch-icon.png`: generated icons.
- `scripts/generate-icons.mjs`: deterministic PNG generation.
- `public/privacy.html`, `public/terms.html`, `public/refunds.html`, `public/acceptable-use.html`: launch policy pages.
- `public/sw.js`: private-route cache exclusions and updated icon cache.
- `index.html`, `public/manifest.json`, `README.md`, `wrangler.toml`: package and deployment contract.

### Shared response shapes

```js
/**
 * @typedef {Object} AccountSummary
 * @property {{ id: string, email: string|null, isAdmin: boolean }} user
 * @property {{ total: number, free: number, paid: number, promotional: number }} balance
 * @property {{ id: string, revisionsRemaining: number, revisionDeadline: string }|null} activeTrip
 */

/**
 * @typedef {Object} PlanningJobSummary
 * @property {string} jobId
 * @property {'initial'|'revision'} kind
 * @property {string|null} tripId
 * @property {string} expiresAt
 * @property {number|null} revisionsRemaining
 */

/**
 * @typedef {Object} ApiErrorBody
 * @property {{ code: string, message: string }} error
 */
```

---

### Task 1: Install Dependencies and Lock the Environment Contract

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `.gitignore`
- Create: `.env.example`
- Create: `.dev.vars.example`
- Create: `src/lib/publicConfig.js`
- Create: `src/lib/publicConfig.test.js`

**Interfaces:**
- Produces: `getPublicConfig(env): { supabaseUrl: string, supabaseAnonKey: string, turnstileSiteKey: string }`.
- Produces: installed `@supabase/supabase-js`, `stripe`, `zod`, and `sharp` packages.

- [ ] **Step 1: Write the failing public-config tests**

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm.cmd test -- src/lib/publicConfig.test.js`

Expected: FAIL because `src/lib/publicConfig.js` does not exist.

- [ ] **Step 3: Install dependencies and implement configuration validation**

Run:

```powershell
npm.cmd install @supabase/supabase-js stripe zod
npm.cmd install --save-dev sharp
```

Create `src/lib/publicConfig.js`:

```js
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
```

Create `.env.example`:

```dotenv
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_TURNSTILE_SITE_KEY=
```

Create `.dev.vars.example`:

```dotenv
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRICE_SINGLE=
STRIPE_PRICE_THREE=
STRIPE_PRICE_TEN=
PROMO_CODE_SECRET=
TURNSTILE_SECRET=
ANTHROPIC_API_KEY=
```

Append this exact environment policy to `.gitignore` so examples are tracked and local values are not:

```gitignore
.env
.env.*
!.env.example
.dev.vars
.dev.vars.*
!.dev.vars.example
```

- [ ] **Step 4: Run the focused tests**

Run: `npm.cmd test -- src/lib/publicConfig.test.js`

Expected: 2 tests pass.

- [ ] **Step 5: Commit**

```powershell
git add package.json package-lock.json .gitignore .env.example .dev.vars.example src/lib/publicConfig.js src/lib/publicConfig.test.js
git commit -m "chore: define launch service configuration"
```

---

### Task 2: Add the Transactional Launch Database

**Files:**
- Create: `supabase/migrations/202607150001_launch_foundation.sql`
- Create: `tests/launch-database-source.test.js`

**Interfaces:**
- Produces RPCs: `grant_initial_free_credit`, `release_expired_jobs`, `reserve_initial_job`, `reserve_revision_job`, `authorize_planning_call`, `complete_planning_job`, `release_planning_job`, `grant_purchase_credits`, `refund_purchase_credits`, `redeem_promotion`.
- Produces tables: `profiles`, `credit_units`, `credit_events`, `trips`, `planning_jobs`, `purchases`, `stripe_events`, `promotion_weeks`, `promotion_redemptions`.

- [ ] **Step 1: Write the failing migration-contract test**

```js
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  "supabase/migrations/202607150001_launch_foundation.sql",
  "utf8",
);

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
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm.cmd test -- tests/launch-database-source.test.js`

Expected: FAIL because the migration does not exist.

- [ ] **Step 3: Create the migration**

Create the SQL migration with these exact invariants:

```sql
create extension if not exists pgcrypto;

create type public.credit_class as enum ('free', 'paid', 'promotional');
create type public.credit_status as enum ('available', 'reserved', 'consumed', 'refunded', 'expired', 'revoked');
create type public.planning_job_kind as enum ('initial', 'revision');
create type public.planning_job_status as enum ('reserved', 'completed', 'released', 'expired');

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  free_credit_granted_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.credit_units (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  class public.credit_class not null,
  status public.credit_status not null default 'available',
  source_type text not null,
  source_id text not null,
  source_index integer not null check (source_index >= 0),
  expires_at timestamptz,
  reservation_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source_type, source_id, source_index)
);

create table public.credit_events (
  id bigint generated always as identity primary key,
  credit_id uuid not null references public.credit_units(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('grant','reserve','consume','release','expire','refund','revoke','adjust')),
  reference_id text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  snapshot jsonb not null,
  revisions_remaining integer not null default 2 check (revisions_remaining between 0 and 2),
  revision_deadline timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.planning_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_id uuid references public.trips(id) on delete cascade,
  credit_id uuid references public.credit_units(id) on delete restrict,
  kind public.planning_job_kind not null,
  status public.planning_job_status not null default 'reserved',
  calls_used integer not null default 0 check (calls_used >= 0),
  max_calls integer not null default 16 check (max_calls between 1 and 16),
  result_snapshot jsonb,
  failure_code text,
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create unique index one_active_job_per_user
on public.planning_jobs(user_id)
where status = 'reserved';

create table public.purchases (
  checkout_session_id text primary key,
  user_id uuid not null references auth.users(id) on delete restrict,
  payment_intent_id text,
  package_key text not null check (package_key in ('single','three','ten')),
  quantity integer not null check (quantity in (1,3,10)),
  amount_total integer not null check (amount_total >= 0),
  currency text not null check (currency = 'usd'),
  status text not null check (status in ('paid','refunded','review')),
  created_at timestamptz not null default now(),
  refunded_at timestamptz
);

create table public.stripe_events (
  event_id text primary key,
  event_type text not null,
  status text not null check (status in ('processing','processed','failed')),
  error_code text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create table public.promotion_weeks (
  week_start date primary key,
  revision integer not null default 0 check (revision >= 0),
  active boolean not null default true,
  redemption_limit integer not null default 25 check (redemption_limit = 25),
  redemption_count integer not null default 0 check (redemption_count between 0 and 25),
  rotated_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.promotion_redemptions (
  week_start date not null references public.promotion_weeks(week_start) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (week_start, user_id)
);

create or replace function public.append_credit_event(
  p_credit uuid, p_user uuid, p_action text, p_reference text, p_metadata jsonb default '{}'::jsonb
) returns void language sql security definer set search_path = public as $$
  insert into public.credit_events(credit_id,user_id,action,reference_id,metadata)
  values (p_credit,p_user,p_action,p_reference,coalesce(p_metadata,'{}'::jsonb));
$$;

create or replace function public.grant_units(
  p_user uuid, p_class public.credit_class, p_count integer,
  p_source_type text, p_source_id text, p_expires_at timestamptz default null
) returns integer language plpgsql security definer set search_path = public as $$
declare i integer; v_id uuid; v_granted integer := 0;
begin
  if p_count < 1 or p_count > 10 then raise exception 'invalid_credit_count'; end if;
  for i in 0..p_count-1 loop
    insert into public.credit_units(user_id,class,source_type,source_id,source_index,expires_at)
    values (p_user,p_class,p_source_type,p_source_id,i,p_expires_at)
    on conflict (user_id,source_type,source_id,source_index) do nothing
    returning id into v_id;
    if v_id is not null then
      perform public.append_credit_event(v_id,p_user,'grant',p_source_id,jsonb_build_object('class',p_class));
      v_granted := v_granted + 1;
    end if;
    v_id := null;
  end loop;
  return v_granted;
end;
$$;

create or replace function public.grant_initial_free_credit(p_user uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  insert into public.profiles(user_id) values (p_user) on conflict (user_id) do nothing;
  select public.grant_units(p_user,'free',1,'initial_free',p_user::text,null) into v_count;
  update public.profiles set free_credit_granted_at = coalesce(free_credit_granted_at,now()) where user_id=p_user;
  return v_count;
end;
$$;

create or replace function public.expire_user_promotions(p_user uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare r record; v_count integer := 0;
begin
  for r in select id from public.credit_units
    where user_id=p_user and class='promotional' and status='available' and expires_at <= now()
    for update
  loop
    update public.credit_units set status='expired',updated_at=now() where id=r.id;
    perform public.append_credit_event(r.id,p_user,'expire','scheduled_expiry');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.release_expired_jobs(p_user uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare r record; v_status public.credit_status; v_count integer := 0;
begin
  for r in select id,credit_id from public.planning_jobs
    where user_id=p_user and status='reserved' and expires_at<=now() for update
  loop
    update public.planning_jobs set status='expired',failure_code='job_expired',completed_at=now() where id=r.id;
    if r.credit_id is not null then
      select case when expires_at is not null and expires_at<=now()
        then 'expired'::public.credit_status else 'available'::public.credit_status end
      into v_status from public.credit_units where id=r.credit_id;
      update public.credit_units set status=v_status,reservation_id=null,updated_at=now() where id=r.credit_id;
      perform public.append_credit_event(r.credit_id,p_user,case when v_status='expired' then 'expire' else 'release' end,r.id::text);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.reserve_initial_job(p_user uuid)
returns table(job_id uuid, expires_at timestamptz) language plpgsql security definer set search_path = public as $$
declare v_credit uuid; v_job uuid := gen_random_uuid(); v_exp timestamptz := now()+interval '30 minutes';
begin
  perform public.expire_user_promotions(p_user);
  perform public.release_expired_jobs(p_user);
  if exists(select 1 from public.planning_jobs where user_id=p_user and status='reserved') then raise exception 'active_job_exists'; end if;
  select id into v_credit from public.credit_units
  where user_id=p_user and status='available' and (expires_at is null or expires_at>now())
  order by case class when 'promotional' then 0 when 'free' then 1 else 2 end, expires_at nulls last, created_at
  limit 1 for update skip locked;
  if v_credit is null then raise exception 'no_credits'; end if;
  update public.credit_units set status='reserved',reservation_id=v_job,updated_at=now() where id=v_credit;
  insert into public.planning_jobs(id,user_id,credit_id,kind,expires_at) values(v_job,p_user,v_credit,'initial',v_exp);
  perform public.append_credit_event(v_credit,p_user,'reserve',v_job::text);
  return query select v_job,v_exp;
end;
$$;

create or replace function public.reserve_revision_job(p_user uuid,p_trip uuid)
returns table(job_id uuid, expires_at timestamptz) language plpgsql security definer set search_path = public as $$
declare v_job uuid := gen_random_uuid(); v_exp timestamptz := now()+interval '30 minutes'; v_trip public.trips%rowtype;
begin
  perform public.release_expired_jobs(p_user);
  select * into v_trip from public.trips where id=p_trip and owner_id=p_user for update;
  if not found then raise exception 'trip_not_found'; end if;
  if v_trip.revision_deadline<=now() then raise exception 'revision_expired'; end if;
  if v_trip.revisions_remaining<=0 then raise exception 'no_revisions'; end if;
  if exists(select 1 from public.planning_jobs where user_id=p_user and status='reserved') then raise exception 'active_job_exists'; end if;
  insert into public.planning_jobs(id,user_id,trip_id,kind,expires_at) values(v_job,p_user,p_trip,'revision',v_exp);
  return query select v_job,v_exp;
end;
$$;

create or replace function public.authorize_planning_call(p_user uuid,p_job uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_job public.planning_jobs%rowtype;
begin
  select * into v_job from public.planning_jobs where id=p_job and user_id=p_user for update;
  if not found or v_job.status<>'reserved' or v_job.expires_at<=now() or v_job.calls_used>=v_job.max_calls then return false; end if;
  update public.planning_jobs set calls_used=calls_used+1 where id=p_job;
  return true;
end;
$$;

create or replace function public.complete_planning_job(p_user uuid,p_job uuid,p_snapshot jsonb)
returns table(trip_id uuid,revisions_remaining integer,revision_deadline timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_job public.planning_jobs%rowtype; v_trip public.trips%rowtype;
begin
  select * into v_job from public.planning_jobs where id=p_job and user_id=p_user for update;
  if not found or v_job.status<>'reserved' or v_job.expires_at<=now() then raise exception 'job_not_active'; end if;
  if v_job.kind='initial' then
    insert into public.trips(owner_id,snapshot,revision_deadline) values(p_user,p_snapshot,now()+interval '7 days') returning * into v_trip;
    update public.credit_units set status='consumed',updated_at=now() where id=v_job.credit_id;
    perform public.append_credit_event(v_job.credit_id,p_user,'consume',p_job::text);
  else
    update public.trips set snapshot=p_snapshot,revisions_remaining=revisions_remaining-1,updated_at=now()
    where id=v_job.trip_id and owner_id=p_user and revisions_remaining>0 returning * into v_trip;
    if not found then raise exception 'no_revisions'; end if;
  end if;
  update public.planning_jobs set status='completed',result_snapshot=p_snapshot,trip_id=v_trip.id,completed_at=now() where id=p_job;
  return query select v_trip.id,v_trip.revisions_remaining,v_trip.revision_deadline;
end;
$$;

create or replace function public.release_planning_job(p_user uuid,p_job uuid,p_failure text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_job public.planning_jobs%rowtype; v_status public.credit_status;
begin
  select * into v_job from public.planning_jobs where id=p_job and user_id=p_user for update;
  if not found or v_job.status<>'reserved' then return false; end if;
  update public.planning_jobs set status='released',failure_code=left(p_failure,80),completed_at=now() where id=p_job;
  if v_job.credit_id is not null then
    select case when expires_at is not null and expires_at<=now() then 'expired'::public.credit_status else 'available'::public.credit_status end
    into v_status from public.credit_units where id=v_job.credit_id;
    update public.credit_units set status=v_status,reservation_id=null,updated_at=now() where id=v_job.credit_id;
    perform public.append_credit_event(v_job.credit_id,p_user,case when v_status='expired' then 'expire' else 'release' end,p_job::text);
  end if;
  return true;
end;
$$;

create or replace function public.grant_purchase_credits(
  p_event text,p_session text,p_user uuid,p_payment text,p_package text,p_quantity integer,p_amount integer
) returns integer language plpgsql security definer set search_path = public as $$
declare v_granted integer;
begin
  insert into public.stripe_events(event_id,event_type,status) values(p_event,'checkout.session.completed','processing') on conflict do nothing;
  if not found then return 0; end if;
  insert into public.purchases(checkout_session_id,user_id,payment_intent_id,package_key,quantity,amount_total,currency,status)
  values(p_session,p_user,p_payment,p_package,p_quantity,p_amount,'usd','paid');
  select public.grant_units(p_user,'paid',p_quantity,'stripe_checkout',p_session,null) into v_granted;
  update public.stripe_events set status='processed',processed_at=now() where event_id=p_event;
  return v_granted;
end;
$$;

create or replace function public.refund_purchase_credits(p_event text,p_session text)
returns text language plpgsql security definer set search_path = public as $$
declare v_purchase public.purchases%rowtype; v_used integer;
begin
  insert into public.stripe_events(event_id,event_type,status) values(p_event,'charge.refunded','processing') on conflict do nothing;
  if not found then return 'duplicate'; end if;
  select * into v_purchase from public.purchases where checkout_session_id=p_session for update;
  if not found then raise exception 'purchase_not_found'; end if;
  select count(*) into v_used from public.credit_units where user_id=v_purchase.user_id and source_type='stripe_checkout' and source_id=p_session and status in ('reserved','consumed');
  if v_used>0 then
    update public.purchases set status='review' where checkout_session_id=p_session;
    update public.stripe_events set status='processed',processed_at=now() where event_id=p_event;
    return 'review';
  end if;
  update public.credit_units set status='refunded',updated_at=now() where user_id=v_purchase.user_id and source_type='stripe_checkout' and source_id=p_session and status='available';
  insert into public.credit_events(credit_id,user_id,action,reference_id)
  select id,user_id,'refund',p_event from public.credit_units where user_id=v_purchase.user_id and source_type='stripe_checkout' and source_id=p_session and status='refunded';
  update public.purchases set status='refunded',refunded_at=now() where checkout_session_id=p_session;
  update public.stripe_events set status='processed',processed_at=now() where event_id=p_event;
  return 'refunded';
end;
$$;

create or replace function public.redeem_promotion(p_user uuid,p_week date,p_expires timestamptz)
returns integer language plpgsql security definer set search_path = public as $$
declare v_week public.promotion_weeks%rowtype; v_granted integer;
begin
  select * into v_week from public.promotion_weeks where week_start=p_week for update;
  if not found or not v_week.active then raise exception 'promotion_disabled'; end if;
  if v_week.redemption_count>=v_week.redemption_limit then raise exception 'promotion_full'; end if;
  insert into public.promotion_redemptions(week_start,user_id,expires_at) values(p_week,p_user,p_expires);
  update public.promotion_weeks set redemption_count=redemption_count+1 where week_start=p_week;
  select public.grant_units(p_user,'promotional',3,'weekly_promo',p_week::text,p_expires) into v_granted;
  return v_granted;
exception when unique_violation then
  raise exception 'promotion_already_used';
end;
$$;

alter table public.profiles enable row level security;
alter table public.credit_units enable row level security;
alter table public.credit_events enable row level security;
alter table public.trips enable row level security;
alter table public.planning_jobs enable row level security;
alter table public.purchases enable row level security;
alter table public.stripe_events enable row level security;
alter table public.promotion_weeks enable row level security;
alter table public.promotion_redemptions enable row level security;

create policy profile_self_select on public.profiles for select using (auth.uid()=user_id);
create policy credit_self_select on public.credit_units for select using (auth.uid()=user_id);
create policy credit_event_self_select on public.credit_events for select using (auth.uid()=user_id);
create policy trip_owner_select on public.trips for select using (auth.uid()=owner_id);
create policy job_self_select on public.planning_jobs for select using (auth.uid()=user_id);
create policy purchase_self_select on public.purchases for select using (auth.uid()=user_id);
create policy redemption_self_select on public.promotion_redemptions for select using (auth.uid()=user_id);

revoke all on function public.append_credit_event(uuid,uuid,text,text,jsonb) from public, anon, authenticated;
revoke all on function public.grant_units(uuid,public.credit_class,integer,text,text,timestamptz) from public, anon, authenticated;
revoke all on function public.grant_initial_free_credit(uuid) from public, anon, authenticated;
revoke all on function public.expire_user_promotions(uuid) from public, anon, authenticated;
revoke all on function public.release_expired_jobs(uuid) from public, anon, authenticated;
revoke all on function public.reserve_initial_job(uuid) from public, anon, authenticated;
revoke all on function public.reserve_revision_job(uuid,uuid) from public, anon, authenticated;
revoke all on function public.authorize_planning_call(uuid,uuid) from public, anon, authenticated;
revoke all on function public.complete_planning_job(uuid,uuid,jsonb) from public, anon, authenticated;
revoke all on function public.release_planning_job(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.grant_purchase_credits(text,text,uuid,text,text,integer,integer) from public, anon, authenticated;
revoke all on function public.refund_purchase_credits(text,text) from public, anon, authenticated;
revoke all on function public.redeem_promotion(uuid,date,timestamptz) from public, anon, authenticated;

grant execute on function public.grant_initial_free_credit(uuid) to service_role;
grant execute on function public.reserve_initial_job(uuid) to service_role;
grant execute on function public.reserve_revision_job(uuid,uuid) to service_role;
grant execute on function public.authorize_planning_call(uuid,uuid) to service_role;
grant execute on function public.complete_planning_job(uuid,uuid,jsonb) to service_role;
grant execute on function public.release_planning_job(uuid,uuid,text) to service_role;
grant execute on function public.grant_purchase_credits(text,text,uuid,text,text,integer,integer) to service_role;
grant execute on function public.refund_purchase_credits(text,text) to service_role;
grant execute on function public.redeem_promotion(uuid,date,timestamptz) to service_role;
```

- [ ] **Step 4: Run the schema contract and full current suite**

Run:

```powershell
npm.cmd test -- tests/launch-database-source.test.js
npm.cmd run check
```

Expected: migration contract passes; the existing 37 tests and production build remain green.

- [ ] **Step 5: Commit**

```powershell
git add supabase/migrations/202607150001_launch_foundation.sql tests/launch-database-source.test.js
git commit -m "feat: add transactional launch schema"
```

---

### Task 3: Build the Server Authentication and Account Boundary

**Files:**
- Create: `functions/_shared/http.js`
- Create: `functions/_shared/supabase.js`
- Create: `functions/_shared/auth.js`
- Create: `functions/_shared/account.js`
- Create: `functions/_shared/turnstile.js`
- Create: `functions/_shared/turnstile.test.js`
- Create: `functions/_shared/auth.test.js`
- Create: `functions/api/account/me.js`
- Create: `functions/api/account/me.test.js`

**Interfaces:**
- Produces: `requireUser(request, env, clients?): Promise<{ id, email, isAdmin }>`.
- Produces: `readAccountSummary(admin, user): Promise<AccountSummary>`.
- Produces: `verifyTurnstile(request, env, token, fetchImpl?): Promise<void>`.
- Produces: `GET /api/account/me` with `Cache-Control: no-store`.

- [ ] **Step 1: Write failing auth and account-route tests**

```js
import { describe, expect, it, vi } from "vitest";
import { requireUser } from "./auth.js";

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
});
```

```js
import { describe, expect, it, vi } from "vitest";
import { handleAccountMe } from "./me.js";

describe("account summary", () => {
  it("grants the first free credit idempotently and disables caching", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
    const from = vi.fn().mockReturnValue({
      select: () => ({ eq: () => ({ order: async () => ({ data: [
        { class: "free", status: "available", expires_at: null },
      ], error: null }) }) }),
    });
    const response = await handleAccountMe({
      user: { id: "user-1", email: "friend@example.com", isAdmin: false },
      admin: { rpc, from },
    });
    expect(rpc).toHaveBeenCalledWith("grant_initial_free_credit", { p_user: "user-1" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({ balance: { total: 1, free: 1 } });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm.cmd test -- functions/_shared/auth.test.js functions/_shared/turnstile.test.js functions/api/account/me.test.js`

Expected: FAIL because the modules do not exist.

- [ ] **Step 3: Implement the shared boundary and route**

Create `functions/_shared/http.js`:

```js
export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

export function apiError(code, message, status) {
  return json({ error: { code, message } }, status);
}

export async function readJson(request, maxBytes = 500_000) {
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw Object.assign(new Error("Request too large"), { status: 413, code: "REQUEST_TOO_LARGE" });
  }
  try { return JSON.parse(text); }
  catch { throw Object.assign(new Error("Invalid JSON"), { status: 400, code: "INVALID_JSON" }); }
}
```

Create `functions/_shared/supabase.js`:

```js
import { createClient } from "@supabase/supabase-js";

const options = { auth: { persistSession: false, autoRefreshToken: false } };

export function createAuthClient(env) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, options);
}

export function createAdminClient(env) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, options);
}
```

Create `functions/_shared/turnstile.js`:

```js
export async function verifyTurnstile(request,env,token,fetchImpl=fetch){
  if(!env.TURNSTILE_SECRET)return;
  if(!token)throw {status:403,code:"HUMAN_CHECK_REQUIRED",message:"Complete the human check and try again."};
  const body=new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token,remoteip:request.headers.get("cf-connecting-ip")||""});
  let response;
  try{response=await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body});}
  catch{throw {status:502,code:"HUMAN_CHECK_UNAVAILABLE",message:"Human verification is temporarily unavailable."};}
  const result=await response.json().catch(()=>({success:false}));
  if(!result.success)throw {status:403,code:"HUMAN_CHECK_FAILED",message:"Human check failed. Refresh it and try again."};
}
```

Test missing token, provider rejection, network failure, and success with an injected `fetchImpl`.

Create `functions/_shared/auth.js`:

```js
import { createAuthClient } from "./supabase.js";

export async function requireUser(request, env, clients = {}) {
  const value = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(value);
  if (!match) throw { status: 401, code: "AUTH_REQUIRED", message: "Sign in to continue." };
  const auth = clients.auth || createAuthClient(env);
  const { data, error } = await auth.auth.getUser(match[1]);
  if (error || !data.user) throw { status: 401, code: "AUTH_INVALID", message: "Your sign-in link has expired. Sign in again." };
  return {
    id: data.user.id,
    email: data.user.email || null,
    isAdmin: data.user.app_metadata?.role === "admin",
  };
}

export function requireAdmin(user) {
  if (!user?.isAdmin) throw { status: 403, code: "ADMIN_REQUIRED", message: "Administrator access required." };
  return user;
}
```

Create `functions/_shared/account.js`:

```js
export async function readAccountSummary(admin, user) {
  const { error: grantError } = await admin.rpc("grant_initial_free_credit", { p_user: user.id });
  if (grantError) throw new Error("FREE_CREDIT_GRANT_FAILED");
  const { data: credits, error } = await admin.from("credit_units")
    .select("class,status,expires_at").eq("user_id", user.id).order("created_at");
  if (error) throw new Error("ACCOUNT_READ_FAILED");
  const available = (credits || []).filter((credit) =>
    credit.status === "available" && (!credit.expires_at || Date.parse(credit.expires_at) > Date.now()));
  const count = (name) => available.filter((credit) => credit.class === name).length;
  return {
    user,
    balance: {
      total: available.length,
      free: count("free"),
      paid: count("paid"),
      promotional: count("promotional"),
    },
    activeTrip: null,
  };
}
```

Create `functions/api/account/me.js`:

```js
import { requireUser } from "../../_shared/auth.js";
import { readAccountSummary } from "../../_shared/account.js";
import { apiError, json } from "../../_shared/http.js";
import { createAdminClient } from "../../_shared/supabase.js";

export async function handleAccountMe({ user, admin }) {
  return json(await readAccountSummary(admin, user));
}

export async function onRequestGet({ request, env }) {
  try {
    const user = await requireUser(request, env);
    return handleAccountMe({ user, admin: createAdminClient(env) });
  } catch (error) {
    return apiError(error.code || "ACCOUNT_UNAVAILABLE", error.message || "Account services are temporarily unavailable.", error.status || 503);
  }
}
```

- [ ] **Step 4: Run focused tests**

Run: `npm.cmd test -- functions/_shared/auth.test.js functions/_shared/turnstile.test.js functions/api/account/me.test.js`

Expected: all auth and account tests pass.

- [ ] **Step 5: Commit**

```powershell
git add functions/_shared functions/api/account
git commit -m "feat: add authenticated account boundary"
```

---

### Task 4: Add Magic-Link Authentication to React

**Files:**
- Create: `src/lib/supabaseClient.js`
- Create: `src/lib/authenticatedFetch.js`
- Create: `src/features/auth/AuthProvider.jsx`
- Create: `src/features/auth/AuthProvider.test.jsx`
- Create: `src/features/auth/MagicLinkDialog.jsx`
- Create: `src/features/auth/MagicLinkDialog.test.jsx`
- Create: `src/features/auth/AccountMenu.jsx`
- Create: `src/features/security/TurnstileWidget.jsx`
- Create: `src/features/security/TurnstileWidget.test.jsx`
- Modify: `src/main.jsx`
- Modify: `src/App.jsx:1037-1180`

**Interfaces:**
- Produces: `useAuth(): { session, account, loading, signIn, signOut, refreshAccount, requireSignIn }`.
- Consumes: `GET /api/account/me`.

- [ ] **Step 1: Write failing provider and dialog tests**

```jsx
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./AuthProvider.jsx";

function Probe() {
  const auth = useAuth();
  return <div>{auth.loading ? "loading" : auth.account?.balance.total ?? "guest"}</div>;
}

it("loads an authenticated account", async () => {
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "token" } } }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
  };
  const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ balance: { total: 1 } }), { status: 200 }));
  render(<AuthProvider client={client} fetchImpl={fetchImpl}><Probe /></AuthProvider>);
  await waitFor(() => expect(screen.getByText("1")).toBeInTheDocument());
});
```

```jsx
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
vi.mock("../security/TurnstileWidget.jsx", () => ({
  TurnstileWidget: ({ onToken }) => <button onClick={() => onToken("verified-turnstile-token")}>Complete human check</button>,
}));
import { MagicLinkDialog } from "./MagicLinkDialog.jsx";

it("submits a trimmed email and shows a sent state", async () => {
  const onSend = vi.fn().mockResolvedValue(undefined);
  render(<MagicLinkDialog open onClose={() => {}} onSend={onSend} />);
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: " friend@example.com " } });
  fireEvent.click(screen.getByRole("button", { name: "Complete human check" }));
  fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
  await waitFor(() => expect(onSend).toHaveBeenCalledWith("friend@example.com", "verified-turnstile-token"));
  expect(screen.getByText("Check your email")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm.cmd test -- src/features/auth/AuthProvider.test.jsx src/features/auth/MagicLinkDialog.test.jsx src/features/security/TurnstileWidget.test.jsx`

Expected: FAIL because the auth components do not exist.

- [ ] **Step 3: Implement the auth client, provider, dialog, and app wrapper**

Create `src/lib/supabaseClient.js`:

```js
import { createClient } from "@supabase/supabase-js";
import { getPublicConfig } from "./publicConfig.js";

let singleton;
export function getSupabaseClient() {
  if (!singleton) {
    const config = getPublicConfig();
    singleton = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
    });
  }
  return singleton;
}
```

Create `src/lib/authenticatedFetch.js`:

```js
export async function authenticatedFetch(fetchImpl, session, url, init = {}) {
  if (!session?.access_token) throw Object.assign(new Error("Sign in to continue."), { code: "AUTH_REQUIRED" });
  const response = await fetchImpl(url, {
    ...init,
    headers: { ...init.headers, authorization: `Bearer ${session.access_token}` },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error?.message || "Request failed."), { code: body.error?.code || "REQUEST_FAILED", status: response.status });
  return body;
}
```

Create `src/features/auth/AuthProvider.jsx` with a context that:

```jsx
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "../../lib/supabaseClient.js";
import { authenticatedFetch } from "../../lib/authenticatedFetch.js";
import { MagicLinkDialog } from "./MagicLinkDialog.jsx";

const AuthContext = createContext(null);

export function AuthProvider({ children, client = getSupabaseClient(), fetchImpl = fetch }) {
  const [session, setSession] = useState(null);
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);

  const refreshAccount = useCallback(async (nextSession = session) => {
    if (!nextSession) { setAccount(null); return null; }
    const value = await authenticatedFetch(fetchImpl, nextSession, "/api/account/me");
    setAccount(value);
    return value;
  }, [fetchImpl, session]);

  useEffect(() => {
    let active = true;
    client.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session) await refreshAccount(data.session);
      setLoading(false);
    });
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next) refreshAccount(next); else setAccount(null);
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [client, refreshAccount]);

  const signIn = async (email, captchaToken) => {
    if (!captchaToken) throw new Error("Complete the human check to continue.");
    const { error } = await client.auth.signInWithOtp({ email, options: {
      emailRedirectTo: window.location.origin,
      captchaToken,
    } });
    if (error) throw error;
  };
  const signOut = async () => { await client.auth.signOut(); setAccount(null); };
  const requireSignIn = () => { if (!session) { setDialogOpen(true); return false; } return true; };
  const value = useMemo(() => ({ session, account, loading, signIn, signOut, refreshAccount, requireSignIn }), [session, account, loading, refreshAccount]);

  return <AuthContext.Provider value={value}>{children}<MagicLinkDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSend={signIn} /></AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
```

Create `src/features/security/TurnstileWidget.jsx` as the single script loader and renderer for `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`. It receives `siteKey`, calls `window.turnstile.render` with success, expiration, and error callbacks, clears the token on expiration, removes the widget on unmount, and renders a status message when the script cannot load. Its test injects a fake `window.turnstile` and verifies that the callback supplies `verified-turnstile-token`.

Implement `MagicLinkDialog` as a dialog with an email input, pending state, sent state, error text, Escape/close behavior, and the exact accessible labels used by the test. Render `TurnstileWidget`, hold its token in dialog state, disable **Email me a sign-in link** until both email and token exist, and pass both values to `onSend`. Configure Cloudflare Turnstile as Supabase Auth's CAPTCHA provider so `captchaToken` is verified by Supabase during `signInWithOtp`. Implement `AccountMenu` with credit count, promotional expiration when present, sign-out, and links to purchases and policies.

Update `src/main.jsx`:

```jsx
import React from "react";
import { createRoot } from "react-dom/client";
import OffScript from "./App.jsx";
import { AuthProvider } from "./features/auth/AuthProvider.jsx";

createRoot(document.getElementById("root")).render(
  <AuthProvider><OffScript /></AuthProvider>,
);
```

Render `AccountMenu` in the OffScript header and obtain `session`, `account`, `requireSignIn`, and `refreshAccount` from `useAuth()` at the top of `OffScript`.

- [ ] **Step 4: Run auth tests and the production build**

Run:

```powershell
npm.cmd test -- src/features/auth/AuthProvider.test.jsx src/features/auth/MagicLinkDialog.test.jsx src/features/security/TurnstileWidget.test.jsx
npm.cmd run build
```

Expected: auth tests and build pass.

- [ ] **Step 5: Commit**

```powershell
git add src/main.jsx src/App.jsx src/lib src/features/auth src/features/security
git commit -m "feat: add magic-link accounts"
```

---

### Task 5: Gate AI Calls Behind Atomic Planning Jobs

**Files:**
- Create: `functions/_shared/planning.js`
- Create: `functions/_shared/planning.test.js`
- Create: `functions/api/planning/jobs/index.js`
- Create: `functions/api/planning/jobs/[id].js`
- Create: `functions/api/planning/jobs/jobs.test.js`
- Modify: `functions/api/anthropic.js`
- Modify: `functions/api/anthropic.test.js`
- Modify: `functions/_shared/account.js`
- Create: `src/features/billing/planningJobs.js`
- Create: `src/features/billing/planningJobs.test.js`
- Modify: `src/App.jsx:334-559`
- Modify: `src/App.jsx:1282-1450`

**Interfaces:**
- Produces: `POST /api/planning/jobs` body `{ kind: 'initial'|'revision', tripId?: string }`.
- Produces: `PATCH /api/planning/jobs/:id` body `{ action: 'complete', snapshot }` or `{ action: 'release', failureCode }`.
- Produces: `startPlanningJob`, `completePlanningJob`, `releasePlanningJob` browser functions.
- Changes: `/api/anthropic` requires Bearer auth and `x-planning-job`.

- [ ] **Step 1: Write failing planning boundary tests**

```js
import { describe, expect, it } from "vitest";
import { usableTripSchema } from "./planning.js";

describe("usableTripSchema", () => {
  it("accepts a complete day with four named stops", () => {
    expect(usableTripSchema.safeParse({ form: { city: "Lisbon" }, days: [{
      date: "2026-08-01",
      stops: ["A","B","C","D"].map((name, i) => ({ name, time: `${10+i}:00`, type: "activity" })),
    }] }).success).toBe(true);
  });

  it("rejects an incomplete day", () => {
    expect(usableTripSchema.safeParse({ form: { city: "Lisbon" }, days: [{ date: "2026-08-01", stops: [] }] }).success).toBe(false);
  });
});
```

Update the Anthropic test to require authorization:

```js
it("rejects provider calls without an authenticated planning job", async () => {
  const response = await onRequestPost({ request: makeRequest(), env: makeEnv() });
  expect(response.status).toBe(401);
  await expect(response.json()).resolves.toMatchObject({ error: { code: "AUTH_REQUIRED" } });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm.cmd test -- functions/_shared/planning.test.js functions/api/anthropic.test.js`

Expected: FAIL because the schema and new authentication behavior do not exist.

- [ ] **Step 3: Implement server and browser planning-job boundaries**

Create `functions/_shared/planning.js`:

```js
import { z } from "zod";

const stopSchema = z.object({ name: z.string().min(1), time: z.string().min(1), type: z.string().min(1) }).passthrough();
const daySchema = z.object({ date: z.string().min(8), stops: z.array(stopSchema).length(4) }).passthrough();
export const usableTripSchema = z.object({
  form: z.object({ city: z.string().min(1) }).passthrough(),
  days: z.array(daySchema).min(1).max(10),
  meta: z.record(z.unknown()).nullable().optional(),
});

export async function reserveJob(admin, userId, kind, tripId) {
  const fn = kind === "revision" ? "reserve_revision_job" : "reserve_initial_job";
  const args = kind === "revision" ? { p_user: userId, p_trip: tripId } : { p_user: userId };
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.message.includes("no_credits") ? "NO_CREDITS" : "JOB_RESERVATION_FAILED", status: error.message.includes("no_credits") ? 402 : 409 });
  const row = data[0];
  return { jobId: row.job_id, kind, tripId: tripId || null, expiresAt: row.expires_at, revisionsRemaining: null };
}

export async function authorizeJobCall(admin, userId, jobId) {
  const { data, error } = await admin.rpc("authorize_planning_call", { p_user: userId, p_job: jobId });
  if (error || data !== true) throw Object.assign(new Error("Planning job is no longer active."), { code: "JOB_NOT_ACTIVE", status: 409 });
}
```

Create route handlers that use `requireUser`, `verifyTurnstile`, `createAdminClient`, `reserveJob`, `usableTripSchema`, and the complete/release RPCs. Job creation verifies the single-use token in `x-turnstile-token` before reserving an entitlement. Completion must reject an invalid snapshot with `422 INVALID_TRIP` before calling the RPC. Release accepts only an 80-character alphanumeric/underscore failure code.

Modify `functions/api/anthropic.js` so it:

```js
const user = await requireUser(request, env);
const jobId = request.headers.get("x-planning-job") || "";
if (!/^[0-9a-f-]{36}$/i.test(jobId)) return apiError("JOB_REQUIRED", "Start a trip before requesting research.", 409);
await authorizeJobCall(createAdminClient(env), user.id, jobId);
```

Run those checks before rate limiting or the upstream fetch. Remove the old per-provider-call Turnstile verification because the single-use token is verified once when the planning job is created. Preserve the current max-token bounds and provider error mapping.

Create `src/features/billing/planningJobs.js`:

```js
import { authenticatedFetch } from "../../lib/authenticatedFetch.js";

export function startPlanningJob(fetchImpl, session, input, turnstileToken) {
  return authenticatedFetch(fetchImpl, session, "/api/planning/jobs", {
    method: "POST", headers: { "content-type": "application/json", "x-turnstile-token": turnstileToken }, body: JSON.stringify(input),
  });
}
export function completePlanningJob(fetchImpl, session, jobId, snapshot) {
  return authenticatedFetch(fetchImpl, session, `/api/planning/jobs/${jobId}`, {
    method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "complete", snapshot }),
  });
}
export function releasePlanningJob(fetchImpl, session, jobId, failureCode) {
  return authenticatedFetch(fetchImpl, session, `/api/planning/jobs/${jobId}`, {
    method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "release", failureCode }),
  });
}
```

Refactor `researchJSON`, `pickCityCall`, `architectTrip`, `enrichDay`, `generateSingleDay`, `enrichStop`, `fixDayCall`, `tweakCall`, `tinyCall`, and `findWorkingConfig` to accept a final `requestContext` argument. Refactor the component-level `withDoctor` helper to forward the same context to the requested operation and the connection-doctor probes. `researchJSON` and `tinyCall` add:

```js
headers: {
  "Content-Type": "application/json",
  authorization: `Bearer ${requestContext.accessToken}`,
  "x-planning-job": requestContext.jobId,
}
```

Render a fresh `TurnstileWidget` beside the planner's **Build my itinerary** action and hold its token in `generationTurnstileToken`. At the start of `build()`, require sign-in, require that token, and call `startPlanningJob(fetch, session, { kind: "initial" }, generationTurnstileToken)`. Clear/reset the token immediately after the server responds. Pass `{ accessToken: session.access_token, jobId }` to every planning call. Apply the same fresh-token requirement to revision-job creation. After a complete snapshot is assembled, call `completePlanningJob`; on terminal failure call `releasePlanningJob`. Store the returned `tripId`, `revisionsRemaining`, and `revisionDeadline` in React state and refresh the account.

Update `readAccountSummary` to query the newest owner trip and return:

```js
const { data: latestTrips, error: tripError } = await admin.from("trips")
  .select("id,revisions_remaining,revision_deadline")
  .eq("owner_id", user.id).order("created_at", { ascending: false }).limit(1);
if (tripError) throw new Error("ACCOUNT_TRIP_READ_FAILED");
const latest = latestTrips?.[0];
const activeTrip = latest ? {
  id: latest.id,
  revisionsRemaining: latest.revisions_remaining,
  revisionDeadline: latest.revision_deadline,
} : null;
```

Return this `activeTrip` instead of the Task 3 `null` value.

Wrap `refreshDay`, `fixDay`, `applyTweak`, and `researchStop` in revision jobs. Manual reorder, alternative swap, vote, claim, log-spend, sharing, and Undo use no revision. A successful revision completion decrements the displayed count; a failed revision releases the job without decrementing.

- [ ] **Step 4: Run planning tests and full checks**

Run:

```powershell
npm.cmd test -- functions/_shared/planning.test.js functions/api/planning/jobs/jobs.test.js functions/api/anthropic.test.js src/features/billing/planningJobs.test.js
npm.cmd run check
```

Expected: focused tests pass; all tests and build pass.

- [ ] **Step 5: Commit**

```powershell
git add functions/_shared/planning.js functions/_shared/planning.test.js functions/_shared/account.js functions/api/planning functions/api/anthropic.js functions/api/anthropic.test.js src/features/billing/planningJobs.js src/features/billing/planningJobs.test.js src/App.jsx
git commit -m "feat: protect generation with planning jobs"
```

---

### Task 6: Add Stripe Checkout, Wallets, Webhooks, and Pricing

**Files:**
- Create: `functions/_shared/stripe.js`
- Create: `functions/_shared/stripe.test.js`
- Create: `functions/api/checkout/session.js`
- Create: `functions/api/checkout/session.test.js`
- Create: `functions/api/stripe/webhook.js`
- Create: `functions/api/stripe/webhook.test.js`
- Create: `src/features/billing/PricingPanel.jsx`
- Create: `src/features/billing/PricingPanel.test.jsx`
- Modify: `src/App.jsx`

**Interfaces:**
- Produces: `POST /api/checkout/session` body `{ packageKey }`, response `{ url }`.
- Produces: `POST /api/stripe/webhook` with raw-body signature verification.
- Consumes: database RPCs `grant_purchase_credits` and `refund_purchase_credits`.

- [ ] **Step 1: Write failing package and pricing tests**

```js
import { describe, expect, it } from "vitest";
import { getPackage } from "./stripe.js";

describe("Stripe package allow-list", () => {
  const env = { STRIPE_PRICE_SINGLE: "price_1", STRIPE_PRICE_THREE: "price_3", STRIPE_PRICE_TEN: "price_10" };
  it.each([
    ["single",1,499,"price_1"], ["three",3,1199,"price_3"], ["ten",10,2999,"price_10"],
  ])("maps %s", (key, quantity, amount, priceId) => {
    expect(getPackage(env,key)).toEqual({ key, quantity, amount, priceId });
  });
  it("rejects unknown packages", () => expect(() => getPackage(env,"custom")).toThrow("UNKNOWN_PACKAGE"));
});
```

```jsx
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PricingPanel } from "./PricingPanel.jsx";

it("shows approved prices and identifies the recommended pack", () => {
  const onChoose = vi.fn();
  render(<PricingPanel onChoose={onChoose} busyKey="" />);
  expect(screen.getByText("$4.99")).toBeInTheDocument();
  expect(screen.getByText("$11.99")).toBeInTheDocument();
  expect(screen.getByText("$29.99")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Buy 3 trips for $11.99" }));
  expect(onChoose).toHaveBeenCalledWith("three");
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm.cmd test -- functions/_shared/stripe.test.js src/features/billing/PricingPanel.test.jsx`

Expected: FAIL because the Stripe and pricing modules do not exist.

- [ ] **Step 3: Implement Checkout and webhook fulfillment**

Create `functions/_shared/stripe.js`:

```js
import Stripe from "stripe";

const definitions = {
  single: { quantity: 1, amount: 499, envKey: "STRIPE_PRICE_SINGLE" },
  three: { quantity: 3, amount: 1199, envKey: "STRIPE_PRICE_THREE" },
  ten: { quantity: 10, amount: 2999, envKey: "STRIPE_PRICE_TEN" },
};

export function getPackage(env, key) {
  const value = definitions[key];
  if (!value) throw new Error("UNKNOWN_PACKAGE");
  const priceId = env[value.envKey];
  if (!priceId) throw new Error("STRIPE_PRICE_NOT_CONFIGURED");
  return { key, quantity: value.quantity, amount: value.amount, priceId };
}

export function createStripe(env) {
  return new Stripe(env.STRIPE_SECRET_KEY, { httpClient: Stripe.createFetchHttpClient() });
}
```

The Checkout route authenticates the user, resolves only `getPackage`, and creates:

```js
const checkout = await stripe.checkout.sessions.create({
  mode: "payment",
  line_items: [{ price: selected.priceId, quantity: 1 }],
  success_url: `${new URL(request.url).origin}/?checkout=success`,
  cancel_url: `${new URL(request.url).origin}/?checkout=cancelled`,
  client_reference_id: user.id,
  customer_email: user.email || undefined,
  metadata: { user_id: user.id, package_key: selected.key, quantity: String(selected.quantity) },
  payment_intent_data: { metadata: { user_id: user.id, package_key: selected.key } },
});
```

Do not provide `payment_method_types`; Stripe dynamic payment methods determine cards and eligible wallets. Return only `{ url: checkout.url }`.

The webhook reads `await request.text()` before parsing, requires `stripe-signature`, and verifies with:

```js
const event = await stripe.webhooks.constructEventAsync(
  rawBody,
  signature,
  env.STRIPE_WEBHOOK_SECRET,
  undefined,
  Stripe.createSubtleCryptoProvider(),
);
```

For `checkout.session.completed`, require `payment_status === "paid"`, validate package metadata against the allow-list, validate USD amount against the allow-list, then call `grant_purchase_credits`. For `charge.refunded`, read the charge's `payment_intent`, query `purchases.payment_intent_id` through the service-role client, and call `refund_purchase_credits` with the matching `checkout_session_id`. Return 200 for previously processed event IDs and 400 for invalid signatures.

Implement `PricingPanel` with three buttons, best-value text on the three-trip package, per-trip prices, purchase error state, and wallet copy. In `App.jsx`, show the panel when an authenticated account has zero available credits or when the user opens **Buy trips**. On selection, call the Checkout endpoint and assign `window.location.href = url`. On `?checkout=success`, poll `refreshAccount()` with 1, 2, 3, and 5 second delays until the balance changes, then remove the query parameter.

- [ ] **Step 4: Run billing tests and build**

Run:

```powershell
npm.cmd test -- functions/_shared/stripe.test.js functions/api/checkout/session.test.js functions/api/stripe/webhook.test.js src/features/billing/PricingPanel.test.jsx
npm.cmd run build
```

Expected: Checkout, webhook, pricing tests, and build pass.

- [ ] **Step 5: Commit**

```powershell
git add functions/_shared/stripe.js functions/_shared/stripe.test.js functions/api/checkout functions/api/stripe src/features/billing/PricingPanel.jsx src/features/billing/PricingPanel.test.jsx src/App.jsx
git commit -m "feat: sell trip credits with Stripe Checkout"
```

---

### Task 7: Add Weekly Friends-and-Family Codes and Admin Controls

**Files:**
- Create: `functions/_shared/promotions.js`
- Create: `functions/_shared/promotions.test.js`
- Create: `functions/api/promotions/redeem.js`
- Create: `functions/api/promotions/redeem.test.js`
- Create: `functions/api/admin/promotions/current.js`
- Create: `functions/api/admin/promotions/rotate.js`
- Create: `functions/api/admin/promotions/disable.js`
- Create: `supabase/migrations/202607150002_admin_audit.sql`
- Create: `src/features/promotions/PromoRedeemer.jsx`
- Create: `src/features/promotions/PromoRedeemer.test.jsx`
- Create: `src/features/promotions/AdminPromoPanel.jsx`
- Create: `src/features/promotions/AdminPromoPanel.test.jsx`
- Modify: `src/App.jsx`

**Interfaces:**
- Produces: `easternWeekKey(date): YYYY-MM-DD`.
- Produces: `derivePromoCode(secret, weekKey, revision): Promise<string>`.
- Produces: authenticated redemption and admin APIs.

- [ ] **Step 1: Write failing week/code tests**

```js
import { describe, expect, it } from "vitest";
import { derivePromoCode, easternWeekKey } from "./promotions.js";

describe("weekly promotions", () => {
  it("changes at Eastern Monday midnight", () => {
    expect(easternWeekKey(new Date("2026-07-20T03:59:59Z"))).toBe("2026-07-13");
    expect(easternWeekKey(new Date("2026-07-20T04:00:00Z"))).toBe("2026-07-20");
  });

  it("derives stable revision-specific codes", async () => {
    const first = await derivePromoCode("a-secret-with-at-least-32-characters", "2026-07-20", 0);
    const same = await derivePromoCode("a-secret-with-at-least-32-characters", "2026-07-20", 0);
    const rotated = await derivePromoCode("a-secret-with-at-least-32-characters", "2026-07-20", 1);
    expect(first).toMatch(/^OS-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(same).toBe(first);
    expect(rotated).not.toBe(first);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm.cmd test -- functions/_shared/promotions.test.js`

Expected: FAIL because the promotion helper does not exist.

- [ ] **Step 3: Implement weekly code derivation, redemption, and admin UI**

Create `functions/_shared/promotions.js`:

```js
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short",
});
const weekday = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function easternWeekKey(date = new Date()) {
  const parts = Object.fromEntries(formatter.formatToParts(date).filter((p) => p.type !== "literal").map((p) => [p.type,p.value]));
  const local = new Date(Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day)));
  const offset = (weekday[parts.weekday] + 6) % 7;
  local.setUTCDate(local.getUTCDate()-offset);
  return local.toISOString().slice(0,10);
}

export async function derivePromoCode(secret, weekKey, revision) {
  if (String(secret).length < 32) throw new Error("PROMO_SECRET_TOO_SHORT");
  const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(`${weekKey}:${revision}`)));
  const chars = Array.from(bytes.slice(0,8),(byte)=>alphabet[byte%alphabet.length]).join("");
  return `OS-${chars.slice(0,4)}-${chars.slice(4)}`;
}

export function normalizePromoCode(value) {
  return String(value||"").trim().toUpperCase().replace(/\s+/g,"");
}

export function safeCodeEqual(left,right) {
  const a=new TextEncoder().encode(left); const b=new TextEncoder().encode(right);
  if (a.length!==b.length) return false;
  let diff=0; for(let i=0;i<a.length;i+=1) diff|=a[i]^b[i];
  return diff===0;
}
```

The redemption route authenticates, verifies the Turnstile token supplied by `PromoRedeemer`, applies a five-attempt-per-hour account/IP limit, ensures the current `promotion_weeks` row exists with limit 25, derives the current revision code, compares in constant time, and calls `redeem_promotion` with expiration `now + 90 days`. Map database errors to `PROMO_INVALID`, `PROMO_EXPIRED`, `PROMO_DISABLED`, `PROMO_FULL`, and `PROMO_ALREADY_USED` without returning the active code.

Create `supabase/migrations/202607150002_admin_audit.sql`:

```sql
create table public.admin_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('promotion_rotate','promotion_enable','promotion_disable')),
  target_key text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_audit enable row level security;
revoke all on public.admin_audit from public, anon, authenticated;
```

Admin routes call `requireAdmin`. `current` returns the derived code, week key, revision, active state, used count, limit 25, and expiration display. `rotate` increments revision and sets `rotated_at`; `disable` sets the requested boolean active state. Every mutation inserts one service-role `admin_audit` row with actor, action, week key, old state, and new state.

`PromoRedeemer` renders the same `TurnstileWidget`, requires a fresh token, sends it as `x-turnstile-token`, and resets the widget after every attempt.

Implement `PromoRedeemer` with code input, the dynamic success string ``3 trips added · expires ${formattedExpiration}``, and user-safe error states. Implement `AdminPromoPanel` only when `account.user.isAdmin` is true; it displays current code, `used / 25`, time remaining, copy, disable/enable, and emergency rotate with confirmation.

- [ ] **Step 4: Run promotion tests and full checks**

Run:

```powershell
npm.cmd test -- functions/_shared/promotions.test.js functions/api/promotions/redeem.test.js src/features/promotions/PromoRedeemer.test.jsx src/features/promotions/AdminPromoPanel.test.jsx
npm.cmd run check
```

Expected: boundary, redemption, UI tests, and full checks pass.

- [ ] **Step 5: Commit**

```powershell
git add functions/_shared/promotions.js functions/_shared/promotions.test.js functions/api/promotions functions/api/admin/promotions src/features/promotions src/App.jsx supabase/migrations
git commit -m "feat: add rotating friends and family codes"
```

---

### Task 8: Generate and Link the App Icon Package

**Files:**
- Create: `public/icon-master.svg`
- Create: `scripts/generate-icons.mjs`
- Create: `tests/app-icons.test.js`
- Generate: `public/icon-192.png`
- Generate: `public/icon-512.png`
- Generate: `public/apple-touch-icon.png`
- Modify: `public/manifest.json`
- Modify: `index.html`
- Modify: `package.json`

**Interfaces:**
- Produces: `npm.cmd run icons` deterministic icon build.

- [ ] **Step 1: Write the failing icon test**

```js
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

describe("app icons", () => {
  it.each([["icon-192.png",192],["icon-512.png",512],["apple-touch-icon.png",180]])("creates %s", async (file,size) => {
    const metadata = await sharp(`public/${file}`).metadata();
    expect([metadata.width,metadata.height]).toEqual([size,size]);
  });
  it("links the Apple icon and maskable manifest icons", () => {
    expect(readFileSync("index.html","utf8")).toContain('rel="apple-touch-icon"');
    expect(readFileSync("public/manifest.json","utf8")).toContain('"purpose": "any maskable"');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm.cmd test -- tests/app-icons.test.js`

Expected: FAIL because the PNG assets and links do not exist.

- [ ] **Step 3: Create the master and deterministic generator**

Create `public/icon-master.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="title">
  <title id="title">OffScript OS location mark</title>
  <defs>
    <linearGradient id="g" x1="70" y1="65" x2="445" y2="454" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FF6B4A"/>
      <stop offset="1" stop-color="#8B6CFF"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="#120E1E"/>
  <rect x="52" y="52" width="408" height="408" rx="104" fill="url(#g)"/>
  <text x="256" y="310" fill="#fff" font-family="Arial,Helvetica,sans-serif" font-size="184" font-weight="800" text-anchor="middle">OS</text>
  <circle cx="386" cy="139" r="30" fill="#FF6B4A" stroke="#fff" stroke-width="14"/>
</svg>
```

Create `scripts/generate-icons.mjs`:

```js
import sharp from "sharp";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../public/icon-master.svg", import.meta.url));
const outputs = [[192,"icon-192.png"],[512,"icon-512.png"],[180,"apple-touch-icon.png"]];
await Promise.all(outputs.map(([size,name]) => sharp(source).resize(size,size).png({ compressionLevel: 9 }).toFile(fileURLToPath(new URL(`../public/${name}`,import.meta.url)))));
```

Add `"icons": "node scripts/generate-icons.mjs"` and run `npm.cmd run icons`.

Set the manifest icon entries to include `purpose: "any maskable"`, link `/apple-touch-icon.png` in `index.html`, keep theme color `#120E1E`, and correct the existing malformed indentation in the HTML head.

- [ ] **Step 4: Verify icons and production build**

Run:

```powershell
npm.cmd test -- tests/app-icons.test.js
npm.cmd run build
```

Expected: icon dimensions, metadata links, and build pass.

- [ ] **Step 5: Commit**

```powershell
git add public/icon-master.svg public/icon-192.png public/icon-512.png public/apple-touch-icon.png scripts/generate-icons.mjs tests/app-icons.test.js public/manifest.json index.html package.json package-lock.json
git commit -m "feat: add installable OffScript app icons"
```

---

### Task 9: Make Itinerary Stop Cards Expandable and Alert-Aware

**Files:**
- Create: `src/features/itinerary/ExpandableStopCard.jsx`
- Create: `src/features/itinerary/ExpandableStopCard.test.jsx`
- Modify: `src/App.jsx:724-925`
- Modify: `src/App.jsx:1885-1925`
- Modify: `src/App.jsx:2010-2055`
- Modify: `src/features/alerts/TripAlertBanner.test.jsx`

**Interfaces:**
- Produces controlled component: `ExpandableStopCard({ id, stopName, expanded, onToggle, summary, badges, children })`.
- App owns `openStopByDay: Record<number, number|null>` so only one stop per day is open.

- [ ] **Step 1: Write failing interaction tests**

```jsx
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ExpandableStopCard } from "./ExpandableStopCard.jsx";

it("exposes an accessible controlled accordion", () => {
  const onToggle = vi.fn();
  const { rerender } = render(<ExpandableStopCard id="stop-0-0" expanded={false} onToggle={onToggle} summary={<span>Morning Museum</span>} badges={<span>$35</span>}><p>Full researched detail</p></ExpandableStopCard>);
  const button = screen.getByRole("button", { name: "Morning Museum" });
  expect(button).toHaveAttribute("aria-expanded","false");
  expect(screen.queryByText("Full researched detail")).not.toBeInTheDocument();
  fireEvent.click(button);
  expect(onToggle).toHaveBeenCalledTimes(1);
  rerender(<ExpandableStopCard id="stop-0-0" expanded onToggle={onToggle} summary={<span>Morning Museum</span>} badges={<span>$35</span>}><p>Full researched detail</p></ExpandableStopCard>);
  expect(screen.getByText("Full researched detail")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm.cmd test -- src/features/itinerary/ExpandableStopCard.test.jsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement the accordion shell and integrate current stop content**

Create `ExpandableStopCard.jsx`:

```jsx
export function ExpandableStopCard({ id, stopName, expanded, onToggle, summary, badges, children }) {
  const panelId = `${id}-details`;
  return (
    <article data-testid="itinerary-stop" data-stop-name={stopName} className={`stop-card-shell${expanded ? " is-expanded" : ""}`}>
      <button type="button" className="stop-card-summary" aria-expanded={expanded} aria-controls={panelId} onClick={onToggle}>
        <span className="stop-card-summary__main">{summary}</span>
        <span className="stop-card-summary__badges">{badges}</span>
        <span aria-hidden="true" className="stop-card-summary__chevron">⌄</span>
      </button>
      {expanded && <div id={panelId} className="stop-card-details">{children}</div>}
    </article>
  );
}
```

Add CSS for violet surfaces, coral focus, 180ms opacity/transform transition, 44-pixel header target, hover/pressed state, and a `prefers-reduced-motion: reduce` override.

Refactor the existing `Stop` component so the collapsed summary contains time/number context, venue name, category, approximate cost when available, booking/reservation indicator, reserved empty badge slots for Release 2 allergy/access status, vote status, and research confidence. Move why, tips, links, route, alternatives, vote/move/research/log actions into the expanded body. Pass `stopName={stop.name}` and preserve `anchorId`, Map, reservation, and existing callbacks.

In `OffScript`, add:

```js
const [openStopByDay,setOpenStopByDay]=useState({});
const toggleStop=(dayIndex,stopIndex)=>setOpenStopByDay((current)=>({
  ...current,[dayIndex]:current[dayIndex]===stopIndex?null:stopIndex,
}));
const openStopByName=(name)=>{
  const dayIndex=days.findIndex((day)=>day.stops?.some((stop)=>stop.name===name));
  if(dayIndex<0)return;
  const stopIndex=days[dayIndex].stops.findIndex((stop)=>stop.name===name);
  setOpenStopByDay((current)=>({...current,[dayIndex]:stopIndex}));
  requestAnimationFrame(()=>document.getElementById(`stop-${dayIndex}-${stopIndex}`)?.scrollIntoView({behavior:"smooth",block:"center"}));
};
```

Pass `expanded={openStopByDay[i]===j}` and `onToggle={() => toggleStop(i,j)}` to every stop. Replace the alert's DOM search with `openStopByName(name)` so **View affected stop** expands and focuses the stop.

- [ ] **Step 4: Run stop, alert, DEV, and build checks**

Run:

```powershell
npm.cmd test -- src/features/itinerary/ExpandableStopCard.test.jsx src/features/alerts/TripAlertBanner.test.jsx src/dev/DevDiagnostics.test.jsx
npm.cmd run build
```

Expected: accordion, alert, diagnostics, and build pass.

- [ ] **Step 5: Commit**

```powershell
git add src/features/itinerary src/features/alerts/TripAlertBanner.test.jsx src/App.jsx
git commit -m "feat: add interactive itinerary stop cards"
```

---

### Task 10: Protect Private Data Offline and Publish Launch Policies

**Files:**
- Modify: `public/sw.js`
- Modify: `tests/service-worker-source.test.js`
- Create: `public/privacy.html`
- Create: `public/terms.html`
- Create: `public/refunds.html`
- Create: `public/acceptable-use.html`
- Create: `public/legal.css`
- Create: `scripts/generate-legal-pages.mjs`
- Create: `tests/legal-pages-source.test.js`
- Modify: `src/App.jsx`
- Modify: `package.json`

**Interfaces:**
- Produces: static policy URLs `/privacy.html`, `/terms.html`, `/refunds.html`, `/acceptable-use.html`.
- Guarantees: every new private API route is network-only and no-store.

**Operator input required before Step 3:** Obtain the public support email and legal business display name from the user. Do not invent either value. If either is unavailable, finish the cache work and keep billing disabled until the policy pages can name a real contact.

- [ ] **Step 1: Write failing private-cache and policy tests**

```js
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source=readFileSync("public/sw.js","utf8");
it.each(["/api/account/","/api/planning/","/api/checkout/","/api/promotions/","/api/admin/"])("keeps %s network-only",(route)=>expect(source).toContain(route));
it("never caches authorization-bearing requests",()=>expect(source).toContain('request.headers.has("authorization")'));
```

```js
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
it.each([
  ["privacy.html","Privacy Policy"], ["terms.html","Terms of Service"],
  ["refunds.html","Refund Policy"], ["acceptable-use.html","Acceptable Use Policy"],
])("publishes %s",(file,title)=>expect(readFileSync(`public/${file}`,"utf8")).toContain(title));
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm.cmd test -- tests/service-worker-source.test.js tests/legal-pages-source.test.js`

Expected: FAIL because private-route guards and policy pages are absent.

- [ ] **Step 3: Add explicit cache guards and complete policy drafts**

Before every route-specific cache branch in `public/sw.js`, add:

```js
const PRIVATE_API_PREFIXES=["/api/account/","/api/planning/","/api/checkout/","/api/stripe/","/api/promotions/","/api/admin/"];
if(request.headers.has("authorization")||PRIVATE_API_PREFIXES.some((prefix)=>pathname.startsWith(prefix)))return;
```

Bump all cache names to `v4` and add the three icon files to the shell asset list. Preserve network-first behavior only for public `/api/trip/` and `/api/alert/` GETs.

Create `scripts/generate-legal-pages.mjs` with a reusable HTML renderer. The script must require non-empty `SUPPORT_EMAIL` and `LEGAL_BUSINESS_NAME` environment values, escape them before interpolation, and generate these exact document sections:

```js
const documents={
  "privacy.html":{title:"Privacy Policy",sections:[
    ["Information we collect","We collect your email address, trip preferences, saved itineraries, credit history, and the transaction references needed to operate OffScript. Stripe processes payment-card details; OffScript does not receive or store full card numbers."],
    ["How we use information","We use information to authenticate accounts, create and revise itineraries, maintain credits, prevent abuse, provide support, process refunds, and measure product reliability without recording itinerary content in analytics."],
    ["Service providers","Cloudflare hosts the application, Supabase provides authentication and database services, Stripe processes payments, Google supplies place and weather facts, Brave supplies web search, and the disclosed AI provider assembles plans. Limited trip facts may be processed internationally."],
    ["Sensitive information","Do not submit passport data, booking documents, medical records, exact home addresses, or identifying information about children. Accessibility and dietary needs should be described only as planning constraints."],
    ["Retention and deletion","Private trip, booking, and expense data is deleted within 30 days of an approved account-deletion request. Minimal financial records may be retained when required for tax, accounting, fraud, refund, or legal obligations. Operational logs are normally retained for 30 days."],
    ["Your choices","You may request account-data export or deletion by contacting the support address below. You may also stop using OffScript and sign out at any time."],
  ]},
  "terms.html":{title:"Terms of Service",sections:[
    ["The service","OffScript provides AI-assisted travel planning. It does not sell travel, make reservations, provide emergency services, or guarantee that a venue, route, price, forecast, safety fact, or accessibility detail remains current."],
    ["Accounts","You are responsible for access to your email account and for activity performed through your magic-link session. You must provide accurate information and may not create accounts to evade credit, promotion, or safety limits."],
    ["Credits and revisions","Each verified new account receives one free trip. Paid credits do not expire. Each completed trip includes two successful AI revisions during the seven days after delivery. Promotional credits have no cash value and expire 90 days after redemption."],
    ["Travel responsibility","Verify reservations, opening hours, prices, weather, transportation, entry requirements, health guidance, emergency information, dietary suitability, and accessibility directly with authoritative sources before relying on them."],
    ["Acceptable use","You must follow the Acceptable Use Policy. We may suspend access required to protect users, providers, payment systems, or the service."],
    ["Disclaimers","OffScript is provided on an as-available basis to the maximum extent allowed by law. Nothing in an itinerary is professional medical, legal, safety, or financial advice."],
  ]},
  "refunds.html":{title:"Refund Policy",sections:[
    ["Unused paid credits","You may request a refund of unused paid trip credits within 14 days of purchase by contacting support from the email address used for the account."],
    ["Used credits","A consumed credit is non-refundable unless OffScript failed to deliver a usable itinerary. A technical generation failure automatically returns the reserved credit."],
    ["Promotions","Free and promotional credits have no cash value and are non-refundable. Promotional credits expire 90 days after redemption; paid credits do not expire."],
    ["Manual review","If a refund request covers a purchase whose credits were already reserved or consumed, the request enters manual review. Approved refunds return to the original payment method through Stripe."],
  ]},
  "acceptable-use.html":{title:"Acceptable Use Policy",sections:[
    ["Permitted use","Use OffScript for lawful personal or business travel planning while respecting venue rules, local laws, intellectual property, and the rights and safety of other people."],
    ["Prohibited conduct","Do not automate promotion redemption, evade account or rate limits, probe security controls, scrape private data, interfere with service operation, resell accounts or credits, submit unlawful content, or use itineraries to facilitate harm."],
    ["Prohibited data","Do not submit passwords, payment-card numbers, passports, government identifiers, medical records, booking documents, exact home addresses, or identifying information about children."],
    ["Enforcement","We may block a request, revoke promotional access, suspend an account, preserve evidence, or contact appropriate providers or authorities when reasonably necessary to protect the service or comply with law."],
  ]},
};
```

Use this renderer in the same file:

```js
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const support=process.env.SUPPORT_EMAIL?.trim();
const business=process.env.LEGAL_BUSINESS_NAME?.trim();
if(!support||!business)throw new Error("SUPPORT_EMAIL and LEGAL_BUSINESS_NAME are required");
const escapeHtml=(value)=>String(value).replace(/[&<>"']/g,(character)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[character]);
const nav=Object.entries(documents).map(([file,document])=>`<a href="/${file}">${escapeHtml(document.title)}</a>`).join(" · ");
for(const [file,document] of Object.entries(documents)){
  const sections=document.sections.map(([heading,body])=>`<section><h2>${escapeHtml(heading)}</h2><p>${escapeHtml(body)}</p></section>`).join("\n");
  const html=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(document.title)} · OffScript</title><link rel="stylesheet" href="/legal.css"></head>
<body><header><a href="/">OFFSCRIPT</a></header><main><h1>${escapeHtml(document.title)}</h1><p>Effective July 15, 2026</p>${sections}<section><h2>Contact</h2><p>${escapeHtml(business)} · <a href="mailto:${escapeHtml(support)}">${escapeHtml(support)}</a></p><p><strong>These policies require qualified legal review before OffScript accepts live payments.</strong></p></section></main><footer>${nav}</footer></body></html>`;
  await writeFile(fileURLToPath(new URL(`../public/${file}`,import.meta.url)),html,"utf8");
}
```

Create `public/legal.css`:

```css
:root{color-scheme:dark;font-family:Inter,system-ui,sans-serif;background:#120e1e;color:#f2edff}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at top,#2a1740,#120e1e 42%);line-height:1.65}
header,main,footer{width:min(68ch,calc(100% - 32px));margin-inline:auto}header{padding:28px 0 10px}header a{font-weight:900;letter-spacing:.08em;color:#fff;text-decoration:none}
main{padding:22px 0 48px}h1{font-size:clamp(2rem,7vw,3.6rem);line-height:1.05;margin:.25em 0}h2{color:#ff8a70;font-size:1.15rem;margin-top:2rem}
p{color:#c9c0e3}a{color:#aa98ff}a:focus-visible{outline:3px solid #ff6b4a;outline-offset:4px;border-radius:4px}
footer{border-top:1px solid #46355f;padding:24px 0 42px;color:#a79dc9}@media(max-width:520px){header,main,footer{width:min(100% - 24px,68ch)}main{padding-top:12px}}
```

The renderer must include semantic `header`, `main`, `section`, and `footer` elements; the effective date `July 15, 2026`; the escaped business name; a `mailto:` link to the escaped support email; links to all four policies; and the sentence **These policies require qualified legal review before OffScript accepts live payments.** Add `public/legal.css` with the approved violet/coral visual tokens, readable 68-character measure, visible link focus, and responsive spacing. Add `"legal": "node scripts/generate-legal-pages.mjs"` to `package.json`, run it with the real operator values, and commit the generated pages.

Add footer links to every policy page and a support link in the account menu. Do not enable advertising or third-party behavioral analytics.

- [ ] **Step 4: Run offline, policy, and build checks**

Run:

```powershell
npm.cmd test -- tests/service-worker-source.test.js tests/legal-pages-source.test.js
npm.cmd run build
```

Expected: route guards, policy pages, and build pass.

- [ ] **Step 5: Commit**

```powershell
git add public/sw.js public/privacy.html public/terms.html public/refunds.html public/acceptable-use.html public/legal.css scripts/generate-legal-pages.mjs tests/service-worker-source.test.js tests/legal-pages-source.test.js src/App.jsx package.json
git commit -m "feat: add launch privacy and offline safeguards"
```

---

### Task 11: Extend DEV Diagnostics and End-to-End Release Verification

**Files:**
- Modify: `src/dev/devAssertions.js`
- Modify: `src/dev/devAssertions.test.js`
- Modify: `src/dev/DevDiagnostics.test.jsx`
- Create: `src/dev/devAuthClient.js`
- Create: `src/dev/devAuthClient.test.js`
- Modify: `src/main.jsx`
- Modify: `src/App.jsx`
- Modify: `src/App.package.test.js`
- Create: `tests/launch-foundation-source.test.js`

**Interfaces:**
- Produces DEV assertions: auth/account, credit balance, pricing, promo, expandable stop, alert focus, and app icon metadata.

- [ ] **Step 1: Write failing DEV assertions**

Add fixture elements and expected IDs:

```js
const launchIds=["account-state","credit-balance","pricing-panel","promo-redeemer","expandable-stop"];
it.each(launchIds)("verifies %s",(id)=>{
  const result=runDevAssertions(fixture()).find((item)=>item.id===id);
  expect(result).toEqual(expect.objectContaining({id,passed:true}));
});
```

Add source assertions that `App.jsx` imports `useAuth`, `PricingPanel`, `PromoRedeemer`, and `ExpandableStopCard`, and that `index.html` links the Apple icon.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm.cmd test -- src/dev/devAssertions.test.js src/dev/DevDiagnostics.test.jsx src/dev/devAuthClient.test.js src/App.package.test.js tests/launch-foundation-source.test.js`

Expected: FAIL because the new assertion IDs are absent.

- [ ] **Step 3: Add deterministic DEV fixtures and diagnostics**

Create `src/dev/devAuthClient.js`:

```js
export const DEV_ACCOUNT={user:{id:"dev-user",email:"dev@offscript.local",isAdmin:true},balance:{total:4,free:1,paid:0,promotional:3},activeTrip:{id:"dev-trip",revisionsRemaining:2,revisionDeadline:"2026-07-22T12:00:00Z"}};
export function createDevAuthClient(){
  const session={access_token:"dev-token",user:{id:"dev-user"}};
  return {auth:{
    getSession:async()=>({data:{session}}),
    onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
    signInWithOtp:async()=>({error:null}),
    signOut:async()=>({error:null}),
  }};
}
export async function devAuthFetch(url){
  if(String(url).includes("/api/account/me"))return new Response(JSON.stringify(DEV_ACCOUNT),{status:200,headers:{"content-type":"application/json","cache-control":"no-store"}});
  return new Response(JSON.stringify({error:{code:"DEV_NETWORK_BLOCKED",message:"DEV mode blocks external account calls."}}),{status:503,headers:{"content-type":"application/json"}});
}
```

In `src/main.jsx`, use this client and fetch implementation only when `new URLSearchParams(location.search).get("t") === "DEV"`; ordinary development and production continue to use real Supabase. Add a test proving DEV auth performs no global fetch.

Extend `makeDevFixture()` so DEV mode supplies:

```js
account:{user:{id:"dev-user",email:"dev@offscript.local",isAdmin:true},balance:{total:4,free:1,paid:0,promotional:3}},
promotion:{code:"OS-DEMO-2026",used:7,limit:25,expiresAt:"2026-07-19T23:59:59-04:00"},
tripEntitlement:{id:"dev-trip",revisionsRemaining:2,revisionDeadline:"2026-07-22T12:00:00Z"},
```

Render account, balance, pricing, promotion, and expandable-stop elements with stable `data-testid` values in DEV mode without calling Supabase, Stripe, Turnstile, or the AI provider. Add corresponding entries to `DEV_ASSERTIONS`. Keep **Run again** and **Copy report** functional.

- [ ] **Step 4: Run complete automated and browser verification**

Run:

```powershell
npm.cmd run check
```

Expected: every test file passes and Vite builds production assets.

Then run `npm.cmd run dev -- --host 127.0.0.1` and verify in the in-app browser:

- Desktop DEV diagnostics are all green.
- 390×844 viewport has no horizontal overflow.
- Stop card opens by header, closes when another stop in the same day opens, and supports keyboard activation.
- Alert **View affected stop** opens and focuses the correct card.
- Pricing, promo, balance, and account states render without console errors.
- Reduced-motion emulation removes nonessential expansion animation.

- [ ] **Step 5: Commit**

```powershell
git add src/dev src/main.jsx src/App.jsx src/App.package.test.js tests/launch-foundation-source.test.js
git commit -m "test: verify paid launch foundation in DEV mode"
```

---

### Task 12: Configure Production Services and Deploy the Private Launch

**Files:**
- Modify: `wrangler.toml`
- Modify: `README.md`
- Create: `docs/operations/release-1-launch-runbook.md`

**Interfaces:**
- Produces: private production deployment and operator runbook.

- [ ] **Step 1: Write the failing runbook-contract test**

Create `tests/launch-runbook-source.test.js`:

```js
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
const runbook=readFileSync("docs/operations/release-1-launch-runbook.md","utf8");
it.each(["Supabase migration","Stripe sandbox","Webhook replay","Promotion cap","Turnstile","Custom domain","Rollback"])("documents %s",(item)=>expect(runbook).toContain(item));
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm.cmd test -- tests/launch-runbook-source.test.js`

Expected: FAIL because the runbook does not exist.

- [ ] **Step 3: Create the runbook and production configuration**

The runbook must contain these exact operator checkpoints:

1. Create the Supabase project in a US region, configure the production site URL and redirect URL, run the migration, and set one user's `app_metadata.role` to `admin` through the Supabase administrator surface.
2. Create three one-time Stripe products/prices in USD with exact totals $4.99, $11.99, and $29.99; enable cards and eligible wallets; keep PayPal disabled.
3. Configure Stripe sandbox webhook endpoint `/api/stripe/webhook` for `checkout.session.completed` and `charge.refunded`.
4. Add all server secrets with `npx wrangler pages secret put NAME --project-name offscript`; add Vite public variables in Cloudflare Pages build settings.
5. Configure Turnstile in Supabase Auth for magic-link requests, verify fresh tokens on promotion redemption and planning-job creation, and confirm the provider proxy rejects every request without both a valid session and an authorized planning-job ID.
6. Run sandbox card, Apple Pay on an eligible device, Google Pay on an eligible device, cancellation, duplicate webhook replay, refund, consumed-credit review, promo duplicate, and 26-concurrent-redemption tests.
7. Verify legal review, support email, Stripe Tax product code, threshold monitoring, payout bank, custom domain, and TLS before live mode.
8. Deploy privately with `npm.cmd run deploy`, run DEV diagnostics on the deployed URL, and perform one live $4.99 purchase followed by refund after all earlier gates pass.
9. Roll back by deploying the previous Cloudflare Pages deployment; disable Checkout creation and promotion redemption through environment flags while preserving account access and existing credits.

Add `LAUNCH_BILLING_ENABLED` and `LAUNCH_PROMOTIONS_ENABLED` non-secret variables to `wrangler.toml`. Checkout and redemption routes return 503 with user-safe copy when their flag is not `"true"`. Keep both false until sandbox acceptance passes.

Update README deployment instructions to replace the obsolete KV-only flow with the ordered Supabase, Stripe, Cloudflare, and secret configuration process. State that DeepSeek remains Release 2 and that the current provider secret is temporary.

- [ ] **Step 4: Run the final release gate**

Run:

```powershell
npm.cmd test -- tests/launch-runbook-source.test.js
npm.cmd run check
git diff --check
git status --short
```

Expected: tests and build pass, no whitespace errors, and only intentional Release 1 files are modified.

- [ ] **Step 5: Commit the runbook**

```powershell
git add wrangler.toml README.md docs/operations/release-1-launch-runbook.md tests/launch-runbook-source.test.js
git commit -m "docs: add paid launch deployment runbook"
```

---

## Release 1 Completion Gate

Release 1 is complete only when:

- All unit, API, component, source-contract, DEV, and production-build checks pass.
- Supabase schema and RLS are applied in sandbox and production.
- Free credit concurrency, credit ordering, initial generation, two revisions, expiration, and failure release are verified.
- Stripe sandbox card and eligible wallet flows grant credits only from signed webhooks.
- Duplicate and out-of-order Stripe events do not duplicate credits.
- Refunds revoke unused credits and route consumed credits to review.
- Weekly promotion rotates on Eastern Monday, caps atomically at 25 accounts, grants 3 credits, and supports emergency rotation.
- Private endpoints are no-store and absent from service-worker caches.
- App icons install correctly on Android-compatible and Apple home-screen surfaces.
- Stop cards pass desktop, mobile, keyboard, focus, alert-deep-link, and reduced-motion checks.
- Legal drafts have qualified review, support contact is live, and Stripe Tax monitoring is configured.
- Billing and promotions remain behind independent environment flags until the live acceptance transaction and refund pass.
- The final branch receives a separate code review before publication.
