-- Demo businesses (20261130100000): a demo cannot receive a booking, tenants cannot flip the
-- flags, the claim hands it over with a fresh 14-day trial, and a claimed business CAN book.
--
-- HOW TO RUN
--   supabase db query --linked -f supabase/tests/56_demo_businesses.sql
--
-- Plain SQL. Owner actions run as `authenticated` via request.jwt.claims; the demo_* RPCs run
-- with no JWT (what the service-role script does). ROLLS BACK. Asserts STORED rows after every
-- refusal, not only return codes (CLAUDE.md section 5).
begin;

create temporary table ids (k text primary key, v uuid) on commit drop;
create temporary table res (n int generated always as identity, name text, pass boolean, detail text) on commit drop;

create or replace function pg_temp.id(text) returns uuid language sql as $$ select v from ids where k = $1 $$;
create or replace function pg_temp.chk(p_name text, p_got anyelement, p_want anyelement)
returns void language plpgsql as $$
begin
  insert into res (name, pass, detail)
  values (p_name, p_got::text is not distinct from p_want::text,
          'got ' || coalesce(p_got::text,'<null>') || ' want ' || coalesce(p_want::text,'<null>'));
end; $$;
create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end; $$;
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
end; $$;
create or replace function pg_temp.at(p_day int, p_minute int) returns timestamptz language sql stable as $$
  select (((date_trunc('week', (now() at time zone 'Asia/Dubai')::date + 7))::date + p_day)::timestamp
          + make_interval(mins => p_minute)) at time zone 'Asia/Dubai';
$$;
create or replace function pg_temp.new_user(p_email text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    p_email, extensions.crypt('pw', extensions.gen_salt('bf')), now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb);
  return v;
end; $$;

do $$
declare v_schema text;
begin
  select nspname into v_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to authenticated, anon', v_schema);
  execute format('grant select, insert on %I.ids to authenticated, anon', v_schema);
  execute format('grant select, insert on %I.res to authenticated, anon', v_schema);
  execute format('grant usage, select on all sequences in schema %I to authenticated, anon', v_schema);
end $$;

-- Fixture: a bookable business (Dubai) made the way the demo script makes it.
do $$
declare v_owner uuid; v_biz uuid; v_br uuid; v_svc uuid; v_ann uuid;
begin
  v_owner := pg_temp.new_user('demo56.owner@example.com');
  insert into ids values ('owner', v_owner);
  insert into ids values ('real', pg_temp.new_user('demo56.real@example.com'));
  insert into ids values ('stranger', pg_temp.new_user('demo56.stranger@example.com'));

  perform pg_temp.act_as(v_owner);
  set local role authenticated;
  v_biz := public.create_business_with_owner('Demo56 Barbers','demo56-barbers','AE','AED','Asia/Dubai','en',null,'Main');
  reset role;
  perform pg_temp.as_service();
  insert into ids values ('biz', v_biz);
  select id into v_br from public.branches where business_id = v_biz;
  insert into ids values ('br', v_br);

  insert into public.services (business_id, name, duration_minutes, buffer_minutes)
  values (v_biz, 'Fade', 30, 0) returning id into v_svc;
  insert into ids values ('svc', v_svc);
  insert into public.service_branches (service_id, branch_id, business_id, price_minor, enabled)
  values (v_svc, v_br, v_biz, 6000, true);
  insert into public.staff_profiles (business_id, display_name, sort_order) values (v_biz, 'Barber 1', 1) returning id into v_ann;
  insert into ids values ('ann', v_ann);
  insert into public.staff_branches (staff_id, branch_id, business_id) values (v_ann, v_br, v_biz);
  insert into public.service_staff (service_id, staff_id, business_id) values (v_svc, v_ann, v_biz);
  insert into public.branch_hours (branch_id, business_id, day_of_week, start_minute, end_minute)
  select v_br, v_biz, d, 600, 1380 from generate_series(0,6) d;
  insert into public.staff_working_hours (staff_id, branch_id, business_id, day_of_week, start_minute, end_minute)
  select v_ann, v_br, v_biz, d, 600, 1380 from generate_series(0,6) d;
  update public.booking_settings set minimum_notice_minutes = 0, booking_window_days = 365, slot_interval = 'min_30'
  where branch_id = v_br;
end $$;

-- 1. demo_mark: validation refusals leave the row untouched.
do $$
declare r jsonb;
begin
  r := public.demo_mark(pg_temp.id('biz'), now() - interval '1 day');
  perform pg_temp.chk('mark: past expiry refused', r->>'code', 'invalid_expiry');
  r := public.demo_mark(pg_temp.id('biz'), now() + interval '400 days');
  perform pg_temp.chk('mark: expiry > 1 year refused', r->>'code', 'invalid_expiry');
  r := public.demo_mark(gen_random_uuid(), now() + interval '30 days');
  perform pg_temp.chk('mark: unknown business', r->>'code', 'not_found');
end $$;
select pg_temp.chk('mark refusals: still not a demo',
  (select is_demo::text || '/' || coalesce(demo_expires_at::text, 'null') from public.businesses where id = pg_temp.id('biz')),
  'false/null');

-- 2. demo_mark succeeds; trial end follows the demo expiry (no trial lock while live).
create temporary table t_exp on commit drop as select date_trunc('second', now() + interval '30 days') as v;
do $$
declare r jsonb;
begin
  r := public.demo_mark(pg_temp.id('biz'), (select v from t_exp));
  perform pg_temp.chk('mark: ok', r->>'ok', 'true');
end $$;
select pg_temp.chk('mark: stored is_demo', (select is_demo from public.businesses where id = pg_temp.id('biz')), true);
select pg_temp.chk('mark: stored expiry', (select demo_expires_at from public.businesses where id = pg_temp.id('biz')), (select v from t_exp));
select pg_temp.chk('mark: subscription trial end = expiry',
  (select trial_ends_at from public.business_subscriptions where business_id = pg_temp.id('biz')), (select v from t_exp));
select pg_temp.chk('mark: business stays active', public.business_is_active(pg_temp.id('biz')), true);
select pg_temp.chk('mark: audit row', (select count(*)::int from public.audit_logs where business_id = pg_temp.id('biz') and action = 'demo.marked'), 1);

-- 3. A demo cannot receive a booking: refused before any write.
do $$
declare r jsonb;
begin
  r := public.create_booking(pg_temp.id('br'), pg_temp.id('svc'), pg_temp.at(1, 660), pg_temp.id('ann'),
                             'Demo Visitor', '+971501234567', 'visitor@example.com');
  perform pg_temp.chk('demo booking: refused', r->>'ok', 'false');
  perform pg_temp.chk('demo booking: code demo_business', r->>'code', 'demo_business');
end $$;
select pg_temp.chk('demo booking: no appointment stored',
  (select count(*)::int from public.appointments where business_id = pg_temp.id('biz')), 0);
select pg_temp.chk('demo booking: no client stored',
  (select count(*)::int from public.clients where business_id = pg_temp.id('biz')), 0);
select pg_temp.chk('demo booking: no manage token stored',
  (select count(*)::int from public.booking_manage_tokens t join public.appointments a on a.id = t.appointment_id
    where a.business_id = pg_temp.id('biz')), 0);
select pg_temp.chk('demo booking: nothing queued in the outbox',
  (select count(*)::int from public.message_outbox where business_id = pg_temp.id('biz')), 0);

-- 4. The engine is not callable directly by anyone but the wrapper's owner.
select pg_temp.chk('core: service_role cannot execute create_booking_core',
  has_function_privilege('service_role',
    'public.create_booking_core(uuid, uuid, timestamptz, uuid, text, text, text, text, jsonb, text)', 'execute'), false);
select pg_temp.chk('core: authenticated cannot execute create_booking',
  has_function_privilege('authenticated',
    'public.create_booking(uuid, uuid, timestamptz, uuid, text, text, text, text, jsonb, text)', 'execute'), false);
select pg_temp.chk('demo_mark: authenticated cannot execute',
  has_function_privilege('authenticated', 'public.demo_mark(uuid, timestamptz)', 'execute'), false);
select pg_temp.chk('demo_claim: anon cannot execute',
  has_function_privilege('anon', 'public.demo_claim(uuid, uuid)', 'execute'), false);

-- 5. The owner cannot clear the flag or move the expiry through the table.
create temporary table t_guard (code text) on commit drop;
grant select, insert on t_guard to authenticated;
do $$
begin
  perform pg_temp.act_as(pg_temp.id('owner'));
  set local role authenticated;
  begin
    update public.businesses set is_demo = false, demo_expires_at = null where id = pg_temp.id('biz');
    insert into t_guard values ('updated');
  exception when others then
    insert into t_guard values (sqlstate);
  end;
  begin
    update public.businesses set demo_expires_at = now() + interval '300 days' where id = pg_temp.id('biz');
    insert into t_guard values ('updated');
  exception when others then
    insert into t_guard values (sqlstate);
  end;
  reset role;
  perform pg_temp.as_service();
end $$;
select pg_temp.chk('guard: both owner updates refused with 42501',
  (select string_agg(code, ',' order by code) from t_guard), '42501,42501');
select pg_temp.chk('guard: stored flags unchanged',
  (select is_demo::text || '/' || demo_expires_at::text from public.businesses where id = pg_temp.id('biz')),
  'true/' || (select v from t_exp)::text);

-- 6. get_demo_public: live, then expired.
select pg_temp.chk('public: live demo not expired', public.get_demo_public('demo56-barbers')->>'expired', 'false');
select pg_temp.chk('public: name', public.get_demo_public('DEMO56-Barbers')->>'business_name', 'Demo56 Barbers');
select pg_temp.chk('public: unknown slug is null', public.get_demo_public('no-such-demo56') is null, true);

-- 7. demo_claim refusals leave everything as it was.
do $$
declare r jsonb;
begin
  r := public.demo_claim(pg_temp.id('biz'), pg_temp.id('stranger'));
  perform pg_temp.chk('claim: non-owner refused', r->>'code', 'not_owner');
  r := public.demo_claim(gen_random_uuid(), pg_temp.id('real'));
  perform pg_temp.chk('claim: unknown business', r->>'code', 'not_found');
end $$;
select pg_temp.chk('claim refusals: still a demo with the same expiry',
  (select is_demo::text || '/' || demo_expires_at::text from public.businesses where id = pg_temp.id('biz')),
  'true/' || (select v from t_exp)::text);
select pg_temp.chk('claim refusals: trial end unchanged',
  (select trial_ends_at from public.business_subscriptions where business_id = pg_temp.id('biz')), (select v from t_exp));

-- 8. Hand over: the demo owner adds the real owner (normal path), they claim, then demo_claim.
do $$
declare r jsonb; v_role uuid;
begin
  select id into v_role from public.roles where business_id is null and key = 'owner';
  perform pg_temp.act_as(pg_temp.id('owner'));
  set local role authenticated;
  r := public.add_member_by_email(pg_temp.id('biz'), 'demo56.real@example.com', v_role, null, null);
  reset role;
  perform pg_temp.chk('handover: add_member_by_email ok', r->>'ok', 'true');
  perform pg_temp.act_as(pg_temp.id('real'));
  set local role authenticated;
  r := public.claim_pending_memberships();
  reset role;
  perform pg_temp.as_service();
  r := public.demo_claim(pg_temp.id('biz'), pg_temp.id('real'));
  perform pg_temp.chk('claim: ok', r->>'ok', 'true');
end $$;
select pg_temp.chk('claim: flag cleared',
  (select is_demo::text || '/' || coalesce(demo_expires_at::text, 'null') from public.businesses where id = pg_temp.id('biz')),
  'false/null');
select pg_temp.chk('claim: trialing, no plan',
  (select status::text || '/' || coalesce(plan::text, 'null') from public.business_subscriptions where business_id = pg_temp.id('biz')),
  'trialing/null');
select pg_temp.chk('claim: trial is 14 days from now',
  (select abs(extract(epoch from trial_ends_at - (now() + interval '14 days'))) < 5
     from public.business_subscriptions where business_id = pg_temp.id('biz')), true);
select pg_temp.chk('claim: mirrored on businesses',
  (select b.trial_ends_at = s.trial_ends_at from public.businesses b join public.business_subscriptions s on s.business_id = b.id
    where b.id = pg_temp.id('biz')), true);
select pg_temp.chk('claim: default business set for the new owner',
  (select default_business_id from public.profiles where id = pg_temp.id('real')), pg_temp.id('biz'));
select pg_temp.chk('claim: public demo info gone', public.get_demo_public('demo56-barbers') is null, true);
select pg_temp.chk('claim: second claim refused', public.demo_claim(pg_temp.id('biz'), pg_temp.id('real'))->>'code', 'not_demo');

-- 9. A claimed business CAN receive a booking.
do $$
declare r jsonb;
begin
  r := public.create_booking(pg_temp.id('br'), pg_temp.id('svc'), pg_temp.at(1, 660), pg_temp.id('ann'),
                             'Real Customer', '+971501234568', 'customer@example.com');
  perform pg_temp.chk('claimed booking: ok', r->>'ok', 'true');
  insert into ids values ('appt', (r->>'appointment_id')::uuid);
end $$;
select pg_temp.chk('claimed booking: appointment stored for the right service',
  (select service_id from public.appointments where id = pg_temp.id('appt')), pg_temp.id('svc'));

-- 10. A business with real appointments can never be turned into a demo.
do $$
declare r jsonb;
begin
  r := public.demo_mark(pg_temp.id('biz'), now() + interval '30 days');
  perform pg_temp.chk('mark: business with bookings refused', r->>'code', 'not_allowed');
end $$;
select pg_temp.chk('mark refusal: still not a demo', (select is_demo from public.businesses where id = pg_temp.id('biz')), false);

select
  count(*) filter (where pass) as passed,
  count(*) filter (where not pass) as failed,
  count(*) as total,
  coalesce(jsonb_agg(name || ': ' || detail) filter (where not pass), '[]'::jsonb) as failures
from res;

rollback;
