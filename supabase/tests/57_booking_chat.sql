-- Booking chat (20261224090000): settings and messages are per business and need settings.booking,
-- the feature and chat switches gate the public read, refusals store nothing, anon executes nothing.
--
-- HOW TO RUN
--   supabase db query --linked -f supabase/tests/57_booking_chat.sql
--
-- Plain SQL. Tenant actions run as `authenticated` via request.jwt.claims. ROLLS BACK. Asserts
-- STORED rows after every refusal, not only return codes (CLAUDE.md section 5).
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
-- Runs a one-value jsonb query as a signed-in user; an SQL error comes back as {"error": sqlstate}.
create or replace function pg_temp.as_(p_who text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.id(p_who), 'role', 'authenticated')::text, true);
  begin
    set local role authenticated;
    execute p_sql into r;
    reset role;
  exception when others then
    r := jsonb_build_object('error', sqlstate);
  end;
  perform set_config('request.jwt.claims', '', true);
  return r;
end; $$;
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
  execute format('grant select on %I.ids to authenticated, anon', v_schema);
end $$;

-- Fixture: business A (bookable, with a website WhatsApp number), business B, A's receptionist and staff.
do $$
declare v_biz uuid; v_br uuid; v_svc uuid; v_ann uuid; v_member uuid; r record;
begin
  insert into ids values ('owner', pg_temp.new_user('chat57.owner@example.com'));
  insert into ids values ('ownerb', pg_temp.new_user('chat57.ownerb@example.com'));
  insert into ids values ('reception', pg_temp.new_user('chat57.reception@example.com'));
  insert into ids values ('staffu', pg_temp.new_user('chat57.staff@example.com'));

  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('owner'), 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_biz := public.create_business_with_owner('Chat57 A','chat57-a','AE','AED','Asia/Dubai','en',null,'Main');
  perform public.ensure_website(v_biz);
  perform public.save_website_section(v_biz, 'contact', true, '{"whatsapp":"+971501110000"}'::jsonb);
  reset role;
  update public.websites set brand_color = '#be185d' where business_id = v_biz;
  insert into ids values ('biz', v_biz);

  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('ownerb'), 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_br := public.create_business_with_owner('Chat57 B','chat57-b','AE','AED','Asia/Dubai','en',null,'Main');
  reset role;
  insert into ids values ('bizb', v_br);

  perform set_config('request.jwt.claims', '', true);
  select id into v_br from public.branches where business_id = v_biz;
  insert into public.services (business_id, name, duration_minutes, buffer_minutes)
  values (v_biz, 'Fade', 30, 0) returning id into v_svc;
  insert into public.service_branches (service_id, branch_id, business_id, price_minor, enabled)
  values (v_svc, v_br, v_biz, 6000, true);
  insert into public.staff_profiles (business_id, display_name, sort_order) values (v_biz, 'Barber 1', 1) returning id into v_ann;
  insert into public.staff_branches (staff_id, branch_id, business_id) values (v_ann, v_br, v_biz);
  insert into public.service_staff (service_id, staff_id, business_id) values (v_svc, v_ann, v_biz);
  insert into public.branch_hours (branch_id, business_id, day_of_week, start_minute, end_minute)
  select v_br, v_biz, d, 600, 1380 from generate_series(0,6) d;
  insert into public.staff_working_hours (staff_id, branch_id, business_id, day_of_week, start_minute, end_minute)
  select v_ann, v_br, v_biz, d, 600, 1380 from generate_series(0,6) d;

  for r in select * from (values ('reception','receptionist'),('staffu','staff')) as x(k, role_key) loop
    insert into public.business_members (business_id, user_id, status, joined_at)
    values (v_biz, pg_temp.id(r.k), 'active', now()) returning id into v_member;
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('owner'), 'role', 'authenticated')::text, true);
    insert into public.member_role_assignments (member_id, role_id, branch_id)
    values (v_member, (select id from public.roles where business_id is null and key = r.role_key), v_br);
  end loop;
  perform set_config('request.jwt.claims', '', true);
end $$;

create or replace function pg_temp.save(p_who text, p_biz text, p_enabled boolean, p_phone text, p_faqs jsonb)
returns jsonb language sql as $$
  select pg_temp.as_(p_who, format('select public.save_booking_chat_settings(%L, %L, %L, %L, %L::jsonb)',
    pg_temp.id(p_biz), p_enabled, 'Hello', p_phone, p_faqs))
$$;
create or replace function pg_temp.stored() returns text language sql as $$
  select coalesce((select md5(s::text) from public.booking_chat_settings s where s.business_id = pg_temp.id('biz')), 'none')
$$;
create or replace function pg_temp.msgs() returns int language sql as $$
  select count(*)::int from public.booking_chat_messages where business_id = pg_temp.id('biz')
$$;

-- 1. anon executes nothing; signed-in users cannot call the public pair.
select pg_temp.chk('anon: no RPC is executable',
  (select count(*)::int from unnest(array[
     'public.save_booking_chat_settings(uuid,boolean,text,text,jsonb)',
     'public.set_booking_chat_message_status(uuid,text)',
     'public.get_booking_chat_public(uuid)',
     'public.submit_booking_chat_message(uuid,text,text,text)']) f
   where has_function_privilege('anon', f, 'execute')), 0);
select pg_temp.chk('authenticated: public read and submit not executable',
  has_function_privilege('authenticated', 'public.get_booking_chat_public(uuid)', 'execute')
  or has_function_privilege('authenticated', 'public.submit_booking_chat_message(uuid,text,text,text)', 'execute'), false);
select pg_temp.chk('anon: no table access',
  has_table_privilege('anon', 'public.booking_chat_settings', 'select')
  or has_table_privilege('anon', 'public.booking_chat_messages', 'select'), false);

-- 2. Bad input is refused and nothing is stored.
select pg_temp.chk('faqs: unknown key refused',
  pg_temp.save('owner', 'biz', true, null, '[{"q":"a","a":"b","x":1}]')->>'code', 'invalid_faqs');
select pg_temp.chk('faqs: long question refused',
  pg_temp.save('owner', 'biz', true, null, jsonb_build_array(jsonb_build_object('q', repeat('q', 201), 'a', 'b')))->>'code', 'invalid_faqs');
select pg_temp.chk('faqs: 31 items refused',
  pg_temp.save('owner', 'biz', true, null, (select jsonb_agg(jsonb_build_object('q','q','a','a')) from generate_series(1,31)))->>'code', 'invalid_faqs');
select pg_temp.chk('phone: national format refused', pg_temp.save('owner', 'biz', true, '0501234567', '[]')->>'code', 'invalid_phone');
select pg_temp.chk('refusals: nothing stored', pg_temp.stored(), 'none');

-- 3. The owner saves.
select pg_temp.chk('owner: save ok', pg_temp.save('owner', 'biz', true, null, '[{"q":"Parking?","a":"Yes."}]')->>'ok', 'true');
select pg_temp.chk('owner: stored values',
  (select enabled::text || '/' || greeting || '/' || (faqs->0->>'q') from public.booking_chat_settings where business_id = pg_temp.id('biz')),
  'true/Hello/Parking?');
create temporary table saved on commit drop as select pg_temp.stored() as v;

-- 4. Receptionist, staff and another business: no read, no save.
select pg_temp.chk(who || ': save refused', pg_temp.save(who, 'biz', false, null, '[]')->>'code', 'forbidden')
from unnest(array['reception','staffu','ownerb']) who;
select pg_temp.chk(who || ': sees no settings',
  pg_temp.as_(who, 'select to_jsonb(count(*)) from public.booking_chat_settings')::text, '0')
from unnest(array['reception','staffu','ownerb']) who;
select pg_temp.chk('no direct writes, even for the owner',
  pg_temp.as_('owner', 'update public.booking_chat_settings set enabled = false returning to_jsonb(enabled)')->>'error', '42501');
select pg_temp.chk('...settings unchanged', pg_temp.stored(), (select v from saved));

-- 5. Public read.
create temporary table pub on commit drop as select public.get_booking_chat_public(pg_temp.id('biz')) as d;
select pg_temp.chk('public: name and website whatsapp fallback',
  (select d->>'business_name' || '/' || (d->>'handover_phone') from pub), 'Chat57 A/+971501110000');
select pg_temp.chk('public: brand colour is the website''s',
  (select d->>'brand_color' from pub),
  '#be185d');
select pg_temp.chk('public: one bookable location with 7 days of hours',
  (select jsonb_array_length(d->'locations')::text || '/' || jsonb_array_length(d->'locations'->0->'hours')::text from pub), '1/7');

-- 6. Messages.
select pg_temp.chk('message: bad phone refused',
  public.submit_booking_chat_message(pg_temp.id('biz'), 'Sam', 'abc', 'Hi')->>'code', 'invalid_phone');
select pg_temp.chk('message: empty text refused',
  public.submit_booking_chat_message(pg_temp.id('biz'), 'Sam', '+971501234567', '  ')->>'code', 'invalid_message');
select pg_temp.chk('...nothing stored', pg_temp.msgs(), 0);
select pg_temp.chk('message: valid one ok',
  public.submit_booking_chat_message(pg_temp.id('biz'), ' Sam ', '+971 50 123 4567', 'Hi')->>'ok', 'true');
select pg_temp.chk('...stored once', pg_temp.msgs(), 1);
select pg_temp.chk('...trimmed and normalised',
  (select name || '/' || phone || '/' || status from public.booking_chat_messages where business_id = pg_temp.id('biz')),
  'Sam/+971501234567/new');
insert into ids select 'msg', id from public.booking_chat_messages where business_id = pg_temp.id('biz');

select pg_temp.chk(who || ': sees no messages',
  pg_temp.as_(who, 'select to_jsonb(count(*)) from public.booking_chat_messages')::text, '0')
from unnest(array['reception','staffu','ownerb']) who;
select pg_temp.chk('status: other business gets not_found',
  pg_temp.as_('ownerb', format('select public.set_booking_chat_message_status(%L, %L)', pg_temp.id('msg'), 'done'))->>'code', 'not_found');
select pg_temp.chk('status: receptionist refused',
  pg_temp.as_('reception', format('select public.set_booking_chat_message_status(%L, %L)', pg_temp.id('msg'), 'done'))->>'code', 'forbidden');
select pg_temp.chk('...status unchanged', (select status from public.booking_chat_messages where id = pg_temp.id('msg')), 'new');
select pg_temp.chk('status: owner ok',
  pg_temp.as_('owner', format('select public.set_booking_chat_message_status(%L, %L)', pg_temp.id('msg'), 'done'))->>'ok', 'true');
select pg_temp.chk('...stored done', (select status from public.booking_chat_messages where id = pg_temp.id('msg')), 'done');

-- 7. Chat off.
select pg_temp.chk('chat off: save ok', pg_temp.save('owner', 'biz', false, null, '[]')->>'ok', 'true');
select pg_temp.chk('chat off: public null', public.get_booking_chat_public(pg_temp.id('biz')) is null, true);
select pg_temp.chk('chat off: message refused',
  public.submit_booking_chat_message(pg_temp.id('biz'), 'Sam', '+971501234567', 'Hi')->>'code', 'unavailable');

-- 8. Feature off (paid Solo plan, no add-on).
select pg_temp.save('owner', 'biz', true, null, '[]');
update public.business_subscriptions set status = 'active', plan = 'solo' where business_id = pg_temp.id('biz');
truncate saved;
insert into saved select pg_temp.stored();
select pg_temp.chk('feature off: save refused', pg_temp.save('owner', 'biz', false, null, '[]')->>'code', 'feature_unavailable');
select pg_temp.chk('...settings unchanged', pg_temp.stored(), (select v from saved));
select pg_temp.chk('feature off: public null', public.get_booking_chat_public(pg_temp.id('biz')) is null, true);
select pg_temp.chk('feature off: message refused',
  public.submit_booking_chat_message(pg_temp.id('biz'), 'Sam', '+971501234567', 'Hi')->>'code', 'unavailable');
select pg_temp.chk('...still one message', pg_temp.msgs(), 1);

-- 9. Tenant delete cascades.
delete from public.businesses where id = pg_temp.id('biz');
select pg_temp.chk('delete business: chat rows gone',
  pg_temp.msgs() + (select count(*)::int from public.booking_chat_settings where business_id = pg_temp.id('biz')), 0);

select
  count(*) filter (where pass) as passed,
  count(*) filter (where not pass) as failed,
  count(*) as total,
  coalesce(jsonb_agg(name || ': ' || detail) filter (where not pass), '[]'::jsonb) as failures
from res;

rollback;
