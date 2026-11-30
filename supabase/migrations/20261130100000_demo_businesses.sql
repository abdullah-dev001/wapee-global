-- Demo businesses for sales outreach (`npm run demo:create|claim|delete|list`).
--
-- A demo is a normal business made by the founder's script for a prospect, with a public website
-- and booking page, that is NOT live:
--   * `businesses.is_demo` + `demo_expires_at` (default 30 days, set by the script);
--   * public create_booking refuses a demo BEFORE any write (`demo_business`); the portal booking
--     path goes through the same function, so it is refused too;
--   * the trial lock never fires while the demo is live: the subscription's trial end is kept
--     equal to the demo expiry (business_is_active() itself is unchanged);
--   * after expiry the public pages show "This demo page has expired" (get_demo_public);
--   * tenants (even the demo's owner) can never set or clear the flags: only the service_role
--     RPCs below, called by the script with the service key;
--   * claiming hands it to the real owner: flags cleared, a normal 14-day trial from today.
--
-- Super admin: list_businesses returns is_demo / demo_expires_at for a DEMO badge.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------
alter table public.businesses
  add column if not exists is_demo boolean not null default false,
  add column if not exists demo_expires_at timestamptz;

alter table public.businesses
  add constraint businesses_demo_expiry_matches_flag
  check (is_demo = (demo_expires_at is not null));

create index if not exists businesses_demo_idx
  on public.businesses (demo_expires_at) where is_demo;

comment on column public.businesses.is_demo is
  'Sales demo made by the founder script. Public booking is refused; set/cleared only by demo_mark / demo_claim (service_role).';
comment on column public.businesses.demo_expires_at is
  'When the demo''s public pages switch to "expired". Non-null exactly when is_demo.';

-- ---------------------------------------------------------------------------
-- Guard: tenants cannot touch the demo flags (table-level UPDATE is granted).
-- Same body as 20261024160100 plus the two columns.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_business_guard()
returns trigger language plpgsql set search_path = '' as $guard$
begin
  if auth.uid() is not null and coalesce(current_setting('wapee.plan_sync', true), 'off') <> 'on' then
    if new.plan is distinct from old.plan
       or new.status is distinct from old.status
       or new.trial_ends_at is distinct from old.trial_ends_at
       or new.current_period_end is distinct from old.current_period_end
       or new.plan_activated_at is distinct from old.plan_activated_at then
      raise exception 'plan, status and trial dates are managed by Wapee'
        using errcode = '42501';
    end if;
  end if;
  if auth.uid() is not null
     and (new.is_demo is distinct from old.is_demo
          or new.demo_expires_at is distinct from old.demo_expires_at) then
    raise exception 'demo flags are managed by Wapee' using errcode = '42501';
  end if;
  return new;
end;
$guard$;

-- ---------------------------------------------------------------------------
-- demo_mark: make a business a demo, or move an existing demo's expiry (--force).
-- ---------------------------------------------------------------------------
create or replace function public.demo_mark(p_business_id uuid, p_expires_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_b record;
  v_s record;
begin
  -- Validate everything first; no write before the last check.
  if p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '366 days' then
    return jsonb_build_object('ok', false, 'code', 'invalid_expiry');
  end if;
  select b.id, b.is_demo, b.deleted_at into v_b from public.businesses b where b.id = p_business_id;
  if v_b.id is null or v_b.deleted_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select s.status::text as status, s.plan into v_s
  from public.business_subscriptions s where s.business_id = p_business_id;
  -- Never turn a paying / assigned business into a demo.
  if v_s.status is distinct from 'trialing' or v_s.plan is not null then
    return jsonb_build_object('ok', false, 'code', 'not_allowed');
  end if;
  -- A business that is not yet a demo must be untouched by customers.
  if not v_b.is_demo and exists (select 1 from public.appointments a where a.business_id = p_business_id) then
    return jsonb_build_object('ok', false, 'code', 'not_allowed');
  end if;

  update public.businesses set is_demo = true, demo_expires_at = p_expires_at where id = p_business_id;
  -- Keep the trial end equal to the demo expiry: no trial lock while the demo is live.
  update public.business_subscriptions set trial_ends_at = p_expires_at where business_id = p_business_id;
  insert into public.audit_logs (business_id, actor_user_id, action, entity_type, entity_id, before, after)
  values (p_business_id, null, 'demo.marked', 'business', p_business_id::text,
          jsonb_build_object('is_demo', v_b.is_demo),
          jsonb_build_object('is_demo', true, 'demo_expires_at', p_expires_at));
  return jsonb_build_object('ok', true, 'demo_expires_at', p_expires_at);
end $$;

-- ---------------------------------------------------------------------------
-- demo_claim: the real owner has joined as an active Owner -> a normal business with a fresh
-- 14-day trial. The script adds them (add_member_by_email + claim) BEFORE calling this.
-- ---------------------------------------------------------------------------
create or replace function public.demo_claim(p_business_id uuid, p_new_owner uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_b record;
  v_trial_end timestamptz := now() + interval '14 days';
begin
  select b.id, b.is_demo, b.deleted_at, b.demo_expires_at into v_b
  from public.businesses b where b.id = p_business_id for update;
  if v_b.id is null or v_b.deleted_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not v_b.is_demo then
    return jsonb_build_object('ok', false, 'code', 'not_demo');
  end if;
  if not exists (
    select 1
    from public.business_members bm
    join public.member_role_assignments mra on mra.member_id = bm.id
    join public.roles r on r.id = mra.role_id and r.business_id is null and r.key = 'owner'
    where bm.business_id = p_business_id and bm.user_id = p_new_owner
      and bm.status = 'active' and bm.deleted_at is null
  ) then
    return jsonb_build_object('ok', false, 'code', 'not_owner');
  end if;

  update public.businesses set is_demo = false, demo_expires_at = null where id = p_business_id;
  update public.business_subscriptions
     set status = 'trialing', plan = null, trial_ends_at = v_trial_end, current_period_end = null
   where business_id = p_business_id;
  update public.profiles set default_business_id = p_business_id
   where id = p_new_owner and default_business_id is null;
  insert into public.audit_logs (business_id, actor_user_id, action, entity_type, entity_id, before, after)
  values (p_business_id, null, 'demo.claimed', 'business', p_business_id::text,
          jsonb_build_object('is_demo', true, 'demo_expires_at', v_b.demo_expires_at),
          jsonb_build_object('is_demo', false, 'owner', p_new_owner, 'trial_ends_at', v_trial_end));
  return jsonb_build_object('ok', true, 'trial_ends_at', v_trial_end);
end $$;

-- ---------------------------------------------------------------------------
-- get_demo_public: what the public pages need to know about a demo (null = not a demo).
-- ---------------------------------------------------------------------------
create or replace function public.get_demo_public(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'business_name', b.name,
           'expires_at', b.demo_expires_at,
           'expired', b.demo_expires_at <= now())
  from public.businesses b
  where b.slug::text = lower(p_slug) and b.deleted_at is null and b.is_demo;
$$;

-- ---------------------------------------------------------------------------
-- create_booking: a thin wrapper refuses a demo first, then runs the unchanged engine.
-- The 400-line body is NOT copied: the existing function is renamed to create_booking_core
-- (same OID, same body) and is callable only through this wrapper.
-- portal_create_booking calls public.create_booking by name, so it gets the check as well.
-- ---------------------------------------------------------------------------
alter function public.create_booking(uuid, uuid, timestamptz, uuid, text, text, text, text, jsonb, text)
  rename to create_booking_core;
revoke all on function public.create_booking_core(uuid, uuid, timestamptz, uuid, text, text, text, text, jsonb, text)
  from public, anon, authenticated, service_role;

create function public.create_booking(
  p_branch_id uuid,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_staff_id uuid,
  p_client_name text,
  p_client_phone text,
  p_client_email text default null,
  p_client_notes text default null,
  p_answers jsonb default '[]'::jsonb,
  p_manage_token text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  -- Returned, never raised (a raise would roll back the caller's rate-limit counter).
  if exists (
    select 1 from public.branches br join public.businesses b on b.id = br.business_id
    where br.id = p_branch_id and b.is_demo
  ) then
    return jsonb_build_object('ok', false, 'code', 'demo_business');
  end if;
  return public.create_booking_core(p_branch_id, p_service_id, p_starts_at, p_staff_id, p_client_name,
    p_client_phone, p_client_email, p_client_notes, p_answers, p_manage_token);
end $$;

comment on function public.create_booking(uuid, uuid, timestamptz, uuid, text, text, text, text, jsonb, text) is
  'Public booking write. Refuses demo businesses (demo_business), then runs create_booking_core (the engine).';

-- ---------------------------------------------------------------------------
-- list_businesses (super admin): + is_demo, demo_expires_at. Body otherwise identical to the
-- live definition (20261024160000).
-- ---------------------------------------------------------------------------
create or replace function public.list_businesses(p_search text default null, p_status text default null,
  p_plan text default null, p_limit integer default 20, p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_code text := public.admin_gate();
  v_n integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_search text := nullif(btrim(p_search), '');
  v_items jsonb;
  v_more boolean;
  v_next jsonb;
begin
  if v_code is not null then return jsonb_build_object('ok', false, 'code', v_code); end if;
  if v_search is not null and char_length(v_search) < 2 then
    return jsonb_build_object('ok', false, 'code', 'search_too_short');
  end if;
  if p_status is not null and p_status not in ('trialing', 'active', 'inactive', 'suspended') then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;
  if p_plan is not null and p_plan not in ('solo', 'team', 'business') then
    return jsonb_build_object('ok', false, 'code', 'invalid_plan');
  end if;
  if (p_cursor_created_at is null) <> (p_cursor_id is null) then
    return jsonb_build_object('ok', false, 'code', 'invalid_cursor');
  end if;
  if v_search is not null then
    v_search := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with page as (
    select b.id, b.name, b.slug, b.industry, b.created_at, s.status::text as status, s.plan::text as plan,
           s.trial_ends_at, public.business_is_active(b.id) as is_active,
           b.is_demo, b.demo_expires_at,
           (select count(*) from public.branches br where br.business_id = b.id and br.deleted_at is null) as branch_count,
           (select count(*) from public.staff_profiles sp
             where sp.business_id = b.id and sp.is_active and sp.deleted_at is null) as staff_count
    from public.businesses b
    join public.business_subscriptions s on s.business_id = b.id
    where b.deleted_at is null
      and (p_status is null or s.status::text = p_status)
      and (p_plan is null or s.plan::text = p_plan)
      and (v_search is null or b.name ilike v_search or b.slug::text ilike v_search or exists (
        select 1
        from public.business_members bm
        join public.member_role_assignments mra on mra.member_id = bm.id
        join public.roles r on r.id = mra.role_id and r.business_id is null and r.key = 'owner'
        join public.profiles p on p.id = bm.user_id
        where bm.business_id = b.id and bm.status = 'active' and bm.deleted_at is null
          and p.email ilike v_search
      ))
      and (p_cursor_id is null or (b.created_at, b.id) < (p_cursor_created_at, p_cursor_id))
    order by b.created_at desc, b.id desc
    limit v_n + 1),
  numbered as (select p.*, row_number() over (order by p.created_at desc, p.id desc) rn from page p)
  select coalesce(jsonb_agg(to_jsonb(x) - 'rn' order by x.rn) filter (where x.rn <= v_n), '[]'::jsonb),
         count(*) > v_n,
         (select jsonb_build_object('created_at', y.created_at, 'id', y.id) from numbered y where y.rn = v_n)
    into v_items, v_more, v_next
  from numbered x;

  if p_cursor_id is null then  -- log the search once, not every page
    perform public.write_audit_log(null, 'admin.list_businesses', 'business', null, null,
      jsonb_build_object('search', p_search, 'status', p_status, 'plan', p_plan));
  end if;
  return jsonb_build_object('ok', true, 'items', v_items, 'next_cursor', case when v_more then v_next end);
end $function$;

-- ---------------------------------------------------------------------------
-- Grants: the three demo functions and create_booking are service_role only.
-- ---------------------------------------------------------------------------
revoke all on function public.demo_mark(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.demo_claim(uuid, uuid) from public, anon, authenticated;
revoke all on function public.get_demo_public(text) from public, anon, authenticated;
revoke all on function public.create_booking(uuid, uuid, timestamptz, uuid, text, text, text, text, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.demo_mark(uuid, timestamptz) to service_role;
grant execute on function public.demo_claim(uuid, uuid) to service_role;
grant execute on function public.get_demo_public(text) to service_role;
grant execute on function public.create_booking(uuid, uuid, timestamptz, uuid, text, text, text, text, jsonb, text)
  to service_role;
