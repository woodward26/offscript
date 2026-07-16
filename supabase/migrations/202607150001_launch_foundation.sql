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
  payment_intent_id text not null unique,
  stripe_customer_id text not null check (stripe_customer_id ~ '^cus_[A-Za-z0-9]+$'),
  stripe_price_id text not null check (stripe_price_id ~ '^price_[A-Za-z0-9]+$'),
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

create or replace function public.release_reserved_credit(p_user uuid,p_credit uuid,p_job uuid)
returns public.credit_status language plpgsql security definer set search_path = public as $$
declare v_credit public.credit_units%rowtype; v_purchase_status text; v_status public.credit_status;
begin
  select * into v_credit from public.credit_units as cu
  where cu.id=p_credit and cu.user_id=p_user;
  if not found then return null; end if;
  if v_credit.source_type='stripe_checkout' then
    select p.status into v_purchase_status from public.purchases as p
    where p.user_id=p_user and p.checkout_session_id=v_credit.source_id
    for update;
  end if;
  select * into v_credit from public.credit_units as cu
  where cu.id=p_credit and cu.user_id=p_user and cu.status='reserved' and cu.reservation_id=p_job
  for update;
  if not found then return null; end if;
  v_status := case
    when v_credit.source_type='stripe_checkout' and v_purchase_status in ('review','refunded') then 'refunded'::public.credit_status
    when v_credit.expires_at is not null and v_credit.expires_at<=now() then 'expired'::public.credit_status
    else 'available'::public.credit_status
  end;
  update public.credit_units as cu set status=v_status,reservation_id=null,updated_at=now()
  where cu.id=p_credit and cu.user_id=p_user and cu.status='reserved' and cu.reservation_id=p_job;
  perform public.append_credit_event(p_credit,p_user,
    case when v_status='refunded' then 'refund' when v_status='expired' then 'expire' else 'release' end,
    p_job::text);
  return v_status;
end;
$$;

create or replace function public.release_expired_jobs(p_user uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare r record; v_count integer := 0;
begin
  for r in select id,credit_id from public.planning_jobs
    where user_id=p_user and status='reserved' and expires_at<=now() for update
  loop
    update public.planning_jobs set status='expired',failure_code='job_expired',completed_at=now() where id=r.id;
    if r.credit_id is not null then
      perform public.release_reserved_credit(p_user,r.credit_id,r.id);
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
  if exists(select 1 from public.planning_jobs as pj where pj.user_id=p_user and pj.status='reserved') then raise exception 'active_job_exists'; end if;
  select cu.id into v_credit from public.credit_units as cu
  where cu.user_id=p_user and cu.status='available' and (cu.expires_at is null or cu.expires_at>now())
  order by case cu.class when 'promotional' then 0 when 'free' then 1 else 2 end, cu.expires_at nulls last, cu.created_at
  limit 1 for update skip locked;
  if v_credit is null then raise exception 'no_credits'; end if;
  update public.credit_units as cu set status='reserved',reservation_id=v_job,updated_at=now() where cu.id=v_credit;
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
declare v_job public.planning_jobs%rowtype; v_trip public.trips%rowtype; v_credit public.credit_units%rowtype;
begin
  select * into v_job from public.planning_jobs where id=p_job and user_id=p_user for update;
  if not found or v_job.status<>'reserved' or v_job.expires_at<=now() then raise exception 'job_not_active'; end if;
  if v_job.kind='initial' then
    select * into v_credit from public.credit_units as cu
    where cu.id=v_job.credit_id for update;
    if not found then raise exception 'credit_not_found'; end if;
    if v_credit.class='promotional' and v_credit.expires_at<=now() then raise exception 'credit_expired'; end if;
    insert into public.trips(owner_id,snapshot,revision_deadline) values(p_user,p_snapshot,now()+interval '7 days') returning * into v_trip;
    update public.credit_units set status='consumed',updated_at=now() where id=v_job.credit_id;
    perform public.append_credit_event(v_job.credit_id,p_user,'consume',p_job::text);
  else
    update public.trips as t set snapshot=p_snapshot,revisions_remaining=t.revisions_remaining-1,updated_at=now()
    where t.id=v_job.trip_id and t.owner_id=p_user and t.revisions_remaining>0 and t.revision_deadline>now() returning * into v_trip;
    if not found then
      if exists(select 1 from public.trips as t where t.id=v_job.trip_id and t.owner_id=p_user and t.revision_deadline<=now()) then
        raise exception 'revision_expired';
      end if;
      raise exception 'no_revisions';
    end if;
  end if;
  update public.planning_jobs set status='completed',result_snapshot=p_snapshot,trip_id=v_trip.id,completed_at=now() where id=p_job;
  return query select v_trip.id,v_trip.revisions_remaining,v_trip.revision_deadline;
end;
$$;

create or replace function public.release_planning_job(p_user uuid,p_job uuid,p_failure text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_job public.planning_jobs%rowtype;
begin
  select * into v_job from public.planning_jobs where id=p_job and user_id=p_user for update;
  if not found or v_job.status<>'reserved' then return false; end if;
  update public.planning_jobs set status='released',failure_code=left(p_failure,80),completed_at=now() where id=p_job;
  if v_job.credit_id is not null then
    perform public.release_reserved_credit(p_user,v_job.credit_id,p_job);
  end if;
  return true;
end;
$$;

create or replace function public.grant_purchase_credits(
  p_event text,p_session text,p_user uuid,p_payment text,p_customer text,p_price text,p_package text,p_quantity integer,p_amount integer
) returns integer language plpgsql security definer set search_path = public as $$
declare v_granted integer;
begin
  insert into public.stripe_events(event_id,event_type,status) values(p_event,'checkout.session.completed','processing') on conflict do nothing;
  if not found then return 0; end if;
  insert into public.purchases(checkout_session_id,user_id,payment_intent_id,stripe_customer_id,stripe_price_id,package_key,quantity,amount_total,currency,status)
  values(p_session,p_user,p_payment,p_customer,p_price,p_package,p_quantity,p_amount,'usd','paid');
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
  perform 1 from public.credit_units as cu
  where cu.user_id=v_purchase.user_id and cu.source_type='stripe_checkout' and cu.source_id=p_session
  order by cu.id for update;
  if v_purchase.status='refunded' then
    update public.stripe_events set status='processed',processed_at=now() where event_id=p_event;
    return 'refunded';
  end if;
  with refunded_credits as (
    update public.credit_units as cu set status='refunded',updated_at=now()
    where cu.user_id=v_purchase.user_id and cu.source_type='stripe_checkout' and cu.source_id=p_session and cu.status='available'
    returning cu.id,cu.user_id
  )
  insert into public.credit_events(credit_id,user_id,action,reference_id)
  select id,user_id,'refund',p_event from refunded_credits;
  select count(*) into v_used from public.credit_units as cu where cu.user_id=v_purchase.user_id and cu.source_type='stripe_checkout' and cu.source_id=p_session and cu.status in ('reserved','consumed');
  if v_used>0 then
    update public.purchases set status='review' where checkout_session_id=p_session;
    update public.stripe_events set status='processed',processed_at=now() where event_id=p_event;
    return 'review';
  end if;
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
revoke all on function public.release_reserved_credit(uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function public.release_expired_jobs(uuid) from public, anon, authenticated;
revoke all on function public.reserve_initial_job(uuid) from public, anon, authenticated;
revoke all on function public.reserve_revision_job(uuid,uuid) from public, anon, authenticated;
revoke all on function public.authorize_planning_call(uuid,uuid) from public, anon, authenticated;
revoke all on function public.complete_planning_job(uuid,uuid,jsonb) from public, anon, authenticated;
revoke all on function public.release_planning_job(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.grant_purchase_credits(text,text,uuid,text,text,text,text,integer,integer) from public, anon, authenticated;
revoke all on function public.refund_purchase_credits(text,text) from public, anon, authenticated;
revoke all on function public.redeem_promotion(uuid,date,timestamptz) from public, anon, authenticated;

grant execute on function public.grant_initial_free_credit(uuid) to service_role;
grant execute on function public.release_expired_jobs(uuid) to service_role;
grant execute on function public.reserve_initial_job(uuid) to service_role;
grant execute on function public.reserve_revision_job(uuid,uuid) to service_role;
grant execute on function public.authorize_planning_call(uuid,uuid) to service_role;
grant execute on function public.complete_planning_job(uuid,uuid,jsonb) to service_role;
grant execute on function public.release_planning_job(uuid,uuid,text) to service_role;
grant execute on function public.grant_purchase_credits(text,text,uuid,text,text,text,text,integer,integer) to service_role;
grant execute on function public.refund_purchase_credits(text,text) to service_role;
grant execute on function public.redeem_promotion(uuid,date,timestamptz) to service_role;
