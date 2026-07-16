create table public.promotion_attempts (
  id bigint generated always as identity primary key,
  week_start date not null references public.promotion_weeks(week_start) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  ip_hash text not null check (ip_hash ~ '^[a-f0-9]{64}$'),
  attempted_at timestamptz not null
);
create index promotion_attempts_user_time on public.promotion_attempts(user_id,attempted_at desc);
create index promotion_attempts_ip_time on public.promotion_attempts(ip_hash,attempted_at desc);
create index promotion_attempts_time on public.promotion_attempts(attempted_at);

create table public.admin_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('promotion_rotate','promotion_enable','promotion_disable')),
  target_key text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.ensure_promotion_week(p_week date)
returns setof public.promotion_weeks language plpgsql security definer set search_path = public as $$
begin
  insert into public.promotion_weeks(week_start,redemption_limit)
  values(p_week,25) on conflict (week_start) do nothing;
  return query select w.* from public.promotion_weeks as w where w.week_start=p_week;
end;
$$;

create or replace function public.claim_promotion_attempt(
  p_user uuid,p_ip_hash text,p_week date,p_now timestamptz
) returns boolean language plpgsql security definer set search_path = public as $$
declare v_account_count bigint; v_ip_count bigint;
begin
  if p_user is null or p_ip_hash !~ '^[a-f0-9]{64}$' or p_now is null then
    raise exception 'promotion_attempt_invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('promotion-account:'||p_user::text,0));
  perform pg_advisory_xact_lock(hashtextextended('promotion-ip:'||p_ip_hash,0));
  select count(*) into v_account_count from public.promotion_attempts
    where attempted_at > p_now-interval '1 hour' and user_id=p_user;
  select count(*) into v_ip_count from public.promotion_attempts
    where attempted_at > p_now-interval '1 hour' and ip_hash=p_ip_hash;
  if v_account_count>=5 or v_ip_count>=5 then return false; end if;
  insert into public.promotion_attempts(week_start,user_id,ip_hash,attempted_at)
    values(p_week,p_user,p_ip_hash,p_now);
  delete from public.promotion_attempts where attempted_at < p_now-interval '7 days';
  return true;
end;
$$;

drop function public.redeem_promotion(uuid,date,timestamptz);

create or replace function public.redeem_promotion(
  p_user uuid,p_week date,p_expires timestamptz,p_expected_revision integer
)
returns integer language plpgsql security definer set search_path = public as $$
declare v_week public.promotion_weeks%rowtype; v_granted integer;
begin
  select * into v_week from public.promotion_weeks where week_start=p_week for update;
  if not found then raise exception 'promotion_disabled'; end if;
  if p_expected_revision is null or p_expected_revision<0 or v_week.revision<>p_expected_revision then
    raise exception 'promotion_invalid';
  end if;
  if not v_week.active then raise exception 'promotion_disabled'; end if;
  if v_week.redemption_count>=v_week.redemption_limit then raise exception 'promotion_full'; end if;
  if p_expires<=now() then raise exception 'promotion_expired'; end if;
  insert into public.promotion_redemptions(week_start,user_id,expires_at) values(p_week,p_user,p_expires);
  update public.promotion_weeks set redemption_count=redemption_count+1 where week_start=p_week;
  select public.grant_units(p_user,'promotional',3,'weekly_promo',p_week::text,p_expires) into v_granted;
  return v_granted;
exception when unique_violation then
  raise exception 'promotion_already_used';
end;
$$;

create or replace function public.rotate_promotion_week(p_actor uuid,p_week date)
returns setof public.promotion_weeks language plpgsql security definer set search_path = public as $$
declare v_old public.promotion_weeks%rowtype; v_new public.promotion_weeks%rowtype;
begin
  insert into public.promotion_weeks(week_start,redemption_limit) values(p_week,25)
    on conflict (week_start) do nothing;
  select * into v_old from public.promotion_weeks where week_start=p_week for update;
  update public.promotion_weeks set revision=revision+1,rotated_at=now()
    where week_start=p_week returning * into v_new;
  insert into public.admin_audit(actor_id,action,target_key,metadata)
    values(p_actor,'promotion_rotate',p_week::text,jsonb_build_object(
      'old_revision',v_old.revision,'new_revision',v_new.revision,'active',v_new.active));
  return next v_new;
end;
$$;

create or replace function public.set_promotion_active(p_actor uuid,p_week date,p_active boolean)
returns setof public.promotion_weeks language plpgsql security definer set search_path = public as $$
declare v_old public.promotion_weeks%rowtype; v_new public.promotion_weeks%rowtype;
begin
  if p_active is null then raise exception 'promotion_state_invalid'; end if;
  insert into public.promotion_weeks(week_start,redemption_limit) values(p_week,25)
    on conflict (week_start) do nothing;
  select * into v_old from public.promotion_weeks where week_start=p_week for update;
  update public.promotion_weeks set active=p_active where week_start=p_week returning * into v_new;
  insert into public.admin_audit(actor_id,action,target_key,metadata)
    values(p_actor,case when p_active then 'promotion_enable' else 'promotion_disable' end,p_week::text,
      jsonb_build_object('old_active',v_old.active,'new_active',v_new.active,'revision',v_new.revision));
  return next v_new;
end;
$$;

alter table public.promotion_attempts enable row level security;
alter table public.admin_audit enable row level security;
revoke all on public.promotion_attempts from public, anon, authenticated;
revoke all on public.admin_audit from public, anon, authenticated;
revoke all on function public.ensure_promotion_week(date) from public, anon, authenticated;
revoke all on function public.claim_promotion_attempt(uuid,text,date,timestamptz) from public, anon, authenticated;
revoke all on function public.redeem_promotion(uuid,date,timestamptz,integer) from public, anon, authenticated;
revoke all on function public.rotate_promotion_week(uuid,date) from public, anon, authenticated;
revoke all on function public.set_promotion_active(uuid,date,boolean) from public, anon, authenticated;
grant execute on function public.ensure_promotion_week(date) to service_role;
grant execute on function public.claim_promotion_attempt(uuid,text,date,timestamptz) to service_role;
grant execute on function public.redeem_promotion(uuid,date,timestamptz,integer) to service_role;
grant execute on function public.rotate_promotion_week(uuid,date) to service_role;
grant execute on function public.set_promotion_active(uuid,date,boolean) to service_role;
