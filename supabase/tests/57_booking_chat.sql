-- Booking chat (20261224090000): settings and messages are per business and need settings.booking,
-- the feature and chat switches gate the public read, refusals store nothing, anon executes nothing.
-- AI (20261224110000): session and monthly limits, RLS on sessions and turns.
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
     'public.save_booking_chat_settings(uuid,boolean,text,text,jsonb,boolean)',
     'public.chat_alert_recipients(uuid)',
     'public.enqueue_chat_alerts(uuid)',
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

-- 9. AI (20261224110000): service_role only, limits, RLS on sessions and turns.
select pg_temp.chk('ai: anon and authenticated execute nothing',
  (select count(*)::int from unnest(array['anon','authenticated']) r,
     unnest(array['public.booking_chat_ai_begin(uuid,text)',
                  'public.booking_chat_ai_save(uuid,text,text)']) f
   where has_function_privilege(r, f, 'execute')), 0);
select pg_temp.chk('ai: anon has no table access',
  has_table_privilege('anon', 'public.booking_chat_sessions', 'select')
  or has_table_privilege('anon', 'public.booking_chat_turns', 'select'), false);

create or replace function pg_temp.begin_(p_token text) returns jsonb language sql as $$
  select public.booking_chat_ai_begin(pg_temp.id('biz'), rpad(p_token, 40, 'x'))
$$;
create or replace function pg_temp.sessions() returns text language sql as $$
  select count(*)::text || '/' || coalesce(sum(ai_messages), 0)::text
  from public.booking_chat_sessions where business_id = pg_temp.id('biz')
$$;

select pg_temp.chk('ai: feature off refused', pg_temp.begin_('a')->>'code', 'unavailable');
update public.business_subscriptions set status = 'trialing', plan = null,
  trial_ends_at = now() + interval '10 days' where business_id = pg_temp.id('biz');
update public.businesses set status = 'trialing', trial_ends_at = now() + interval '10 days'
where id = pg_temp.id('biz');
select pg_temp.save('owner', 'biz', false, null, '[]');
select pg_temp.chk('ai: chat off refused', pg_temp.begin_('a')->>'code', 'unavailable');
select pg_temp.save('owner', 'biz', true, null, '[]');
select pg_temp.chk('...no session made', pg_temp.sessions(), '0/0');

select pg_temp.chk('ai: first message ok', pg_temp.begin_('a')->>'ok', 'true');
select pg_temp.chk('ai: same token, same session', pg_temp.begin_('a')->>'ok', 'true');
select pg_temp.chk('...one session, two messages', pg_temp.sessions(), '1/2');
select pg_temp.chk('ai: a token of business A is refused for B',
  (with s as (select pg_temp.save('ownerb', 'bizb', true, null, '[]') as r)
   select public.booking_chat_ai_begin(pg_temp.id('bizb'), rpad('a', 40, 'x'))->>'code' from s),
  'bad_request');

insert into ids select 'sess', id from public.booking_chat_sessions where business_id = pg_temp.id('biz');
select pg_temp.chk('ai: save ok',
  public.booking_chat_ai_save(pg_temp.id('sess'), 'Hi [phone]', repeat('b', 1200))->>'ok', 'true');
select pg_temp.chk('ai: save without an answer ok',
  public.booking_chat_ai_save(pg_temp.id('sess'), 'Still there?', null)->>'ok', 'true');
select pg_temp.chk('...stored turns',
  (select string_agg(role || ':' || char_length(body)::text, ',' order by created_at)
   from public.booking_chat_turns where business_id = pg_temp.id('biz')),
  'customer:10,bot:1000,customer:12');

select pg_temp.chk('ai: owner reads sessions and turns',
  pg_temp.as_('owner', 'select to_jsonb((select count(*) from public.booking_chat_sessions) * 10 + (select count(*) from public.booking_chat_turns))')::text, '13');
select pg_temp.chk(who || ': sees no AI rows',
  pg_temp.as_(who, 'select to_jsonb((select count(*) from public.booking_chat_sessions) + (select count(*) from public.booking_chat_turns))')::text, '0')
from unnest(array['reception','staffu','ownerb']) who;
select pg_temp.chk('ai: no direct writes, even for the owner',
  pg_temp.as_('owner', 'delete from public.booking_chat_turns returning to_jsonb(1)')->>'error', '42501');

-- 20 messages a session.
update public.booking_chat_sessions set ai_messages = 19 where id = pg_temp.id('sess');
select pg_temp.chk('ai: 20th message ok', pg_temp.begin_('a')->>'ok', 'true');
select pg_temp.chk('ai: 21st refused', pg_temp.begin_('a')->>'code', 'session_limit');
select pg_temp.chk('...count stays 20', pg_temp.sessions(), '1/20');

-- Trial: 50 sessions this UTC month; last month's do not count.
insert into public.booking_chat_sessions (business_id, token_hash, started_at)
select pg_temp.id('biz'), rpad('old' || g, 40, 'o'),
       (date_trunc('month', now() at time zone 'utc') at time zone 'utc') - interval '1 second'
from generate_series(1, 60) g;
insert into public.booking_chat_sessions (business_id, token_hash)
select pg_temp.id('biz'), rpad('new' || g, 40, 'n') from generate_series(1, 48) g;
select pg_temp.chk('ai trial: 50th session ok', pg_temp.begin_('fifty')->>'ok', 'true');
select pg_temp.chk('ai trial: 51st refused', pg_temp.begin_('fiftyone')->>'code', 'monthly_limit');
select pg_temp.chk('ai trial: a started session goes on', pg_temp.begin_('fifty')->>'ok', 'true');
select pg_temp.chk('...110 sessions stored', split_part(pg_temp.sessions(), '/', 1), '110');

-- Paid: 300.
update public.business_subscriptions set status = 'active', plan = 'business' where business_id = pg_temp.id('biz');
update public.businesses set status = 'active' where id = pg_temp.id('biz');
insert into public.business_addons (business_id, addon_key, enabled)
values (pg_temp.id('biz'), 'booking_chat', true)
on conflict (business_id, addon_key) do update set enabled = true;
select pg_temp.chk('ai paid: 51st session ok', pg_temp.begin_('fiftyone')->>'ok', 'true');
insert into public.booking_chat_sessions (business_id, token_hash)
select pg_temp.id('biz'), rpad('paid' || g, 40, 'p') from generate_series(1, 248) g;
select pg_temp.chk('ai paid: 300th ok', pg_temp.begin_('threehundred')->>'ok', 'true');
select pg_temp.chk('ai paid: 301st refused', pg_temp.begin_('over')->>'code', 'monthly_limit');

select pg_temp.chk('ai: rate limit rules',
  (select string_agg(scope || ' ' || max_attempts || '/' || window_seconds, ', ' order by window_seconds)
   from public.rate_limit_rules where endpoint = 'booking_chat_ai'),
  'ip 15/60, ip 120/3600, biz 1500/86400');

-- 10. Owner alerts (20261224130000).
select pg_temp.chk('alerts: internal functions not executable by signed-in users',
  has_function_privilege('authenticated', 'public.chat_alert_recipients(uuid)', 'execute')
  or has_function_privilege('authenticated', 'public.enqueue_chat_alerts(uuid)', 'execute'), false);
create or replace function pg_temp.send_(p_name text) returns text language plpgsql as $$
begin
  return public.submit_booking_chat_message(pg_temp.id('biz'), p_name, '+201555000111', 'Alert me')->>'code';
end $$;
-- The newest alert row of an event.
create or replace function pg_temp.row_(p_event text) returns uuid language sql as $$
  select id from public.message_outbox where business_id = pg_temp.id('biz') and event = p_event
  order by created_at desc, (payload->>'name') desc limit 1
$$;
create or replace function pg_temp.rows_(p_name text) returns text language sql as $$
  select coalesce(string_agg(event || ':' || channel, ',' order by event), 'none')
  from public.message_outbox where business_id = pg_temp.id('biz') and payload->>'name' = p_name
$$;

select pg_temp.chk('alerts: recipients are only settings.booking holders',
  (select string_agg((r = pg_temp.id('owner'))::text, ',') from public.chat_alert_recipients(pg_temp.id('biz')) r), 'true');
delete from public.message_outbox where business_id = pg_temp.id('biz');
select pg_temp.chk('alerts: message sent', pg_temp.send_('Alert One'), 'sent');
select pg_temp.chk('alerts: one email and one push queued', pg_temp.rows_('Alert One'), 'chat_message:email,staff_chat_message:push');
select pg_temp.chk('alerts: payload carries the message',
  (select (payload->>'phone') || '/' || (payload->>'message') from public.message_outbox where id = pg_temp.row_('chat_message')),
  '+201555000111/Alert me');
select pg_temp.chk('alerts: addressed to the owner',
  public.outbox_recipient(pg_temp.row_('chat_message'))->>'address', 'chat57.owner@example.com');

-- A queue failure keeps the message.
create or replace function pg_temp.boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$;
create trigger chat57_boom before insert on public.message_outbox for each row execute function pg_temp.boom();
create temporary table before_ on commit drop as select pg_temp.msgs() as n;
select pg_temp.chk('alerts: queue failure still answers sent', pg_temp.send_('Alert Boom'), 'sent');
select pg_temp.chk('alerts: ...message stored', pg_temp.msgs() - (select n from before_), 1);
select pg_temp.chk('alerts: ...nothing queued', pg_temp.rows_('Alert Boom'), 'none');
drop trigger chat57_boom on public.message_outbox;

-- Send-time guard.
select pg_temp.chk('guard: email goes', public.outbox_guard(pg_temp.row_('chat_message')), null::text);
select pg_temp.chk('guard: push without a device', public.outbox_guard(pg_temp.row_('staff_chat_message')), 'no_token');
select pg_temp.as_('owner', $q$select public.register_push_token('ExponentPushToken[chat57-owner-0001]', 'ios')$q$);
select pg_temp.chk('guard: push goes', public.outbox_guard(pg_temp.row_('staff_chat_message')), null::text);

update public.booking_chat_messages set status = 'done' where business_id = pg_temp.id('biz') and name = 'Alert One';
select pg_temp.chk('guard: handled message is stale', public.outbox_guard(pg_temp.row_(e)), 'stale')
from unnest(array['chat_message','staff_chat_message']) e;
update public.booking_chat_messages set status = 'new' where business_id = pg_temp.id('biz') and name = 'Alert One';

update public.booking_chat_settings set enabled = false where business_id = pg_temp.id('biz');
select pg_temp.chk('guard: chat off is stale', public.outbox_guard(pg_temp.row_(e)), 'stale')
from unnest(array['chat_message','staff_chat_message']) e;
update public.booking_chat_settings set enabled = true where business_id = pg_temp.id('biz');

update public.business_addons set enabled = false where business_id = pg_temp.id('biz') and addon_key = 'booking_chat';
select pg_temp.chk('guard: feature off is stale', public.outbox_guard(pg_temp.row_('chat_message')), 'stale');
update public.business_addons set enabled = true where business_id = pg_temp.id('biz') and addon_key = 'booking_chat';

update public.business_members set status = 'disabled' where business_id = pg_temp.id('biz') and user_id = pg_temp.id('reception');
select pg_temp.chk('guard: a member without the permission is stale',
  (select count(*)::int from public.chat_alert_recipients(pg_temp.id('biz')) r where r = pg_temp.id('reception')), 0);

-- Settings toggle: an old app (five arguments) keeps the stored value.
select pg_temp.chk('toggle: turned off',
  pg_temp.as_('owner', format('select public.save_booking_chat_settings(%L, true, %L, null, %L::jsonb, false)',
    pg_temp.id('biz'), 'Hello', '[]'))->>'ok', 'true');
select pg_temp.chk('toggle: old call still saves', pg_temp.save('owner', 'biz', true, null, '[]')->>'ok', 'true');
select pg_temp.chk('toggle: ...and keeps it off',
  (select email_messages from public.booking_chat_settings where business_id = pg_temp.id('biz')), false);
select pg_temp.chk('toggle: queued email is stale', public.outbox_guard(pg_temp.row_('chat_message')), 'stale');
select pg_temp.chk('toggle: message sent', pg_temp.send_('Alert Two'), 'sent');
select pg_temp.chk('toggle: push only', pg_temp.rows_('Alert Two'), 'staff_chat_message:push');
update public.booking_chat_settings set email_messages = true where business_id = pg_temp.id('biz');

-- Push switch.
select pg_temp.chk('push pref: saved',
  pg_temp.as_('owner', format('select public.save_push_preferences(%L, %L::jsonb)', pg_temp.id('biz'), '{"chat_message": false}'))->>'ok', 'true');
select pg_temp.chk('push pref: message sent', pg_temp.send_('Alert Three'), 'sent');
select pg_temp.chk('push pref: email only', pg_temp.rows_('Alert Three'), 'chat_message:email');

-- Caps. Five booking emails to the owner today do not block a chat email.
insert into public.messages (business_id, channel, event, recipient_hash, status)
select pg_temp.id('biz'), 'email', 'low_stock', public.message_recipient_hash('chat57.owner@example.com'), 'sent'
from generate_series(1, 5);
create temporary table three on commit drop as
  select id from public.message_outbox where business_id = pg_temp.id('biz') and payload->>'name' = 'Alert Three';
select pg_temp.chk('cap: recipient cap does not block chat', public.outbox_guard((select id from three)), null::text);
-- And chat emails do not use it up.
update public.messages set event = 'chat_message' where business_id = pg_temp.id('biz') and event = 'low_stock';
insert into public.message_outbox (business_id, branch_id, user_id, channel, event, idempotency_key, payload)
select business_id, branch_id, user_id, 'email', 'low_stock', 'chat57:low', '{}'::jsonb
from public.message_outbox where id = (select id from three);
select pg_temp.chk('cap: chat emails leave booking emails alone',
  public.outbox_guard((select id from public.message_outbox where idempotency_key = 'chat57:low')) is distinct from 'recipient_cap', true);
-- Own cap: 20 chat emails per business per UTC day.
insert into public.message_outbox (business_id, branch_id, user_id, channel, event, idempotency_key, status, claimed_at, payload)
select o.business_id, o.branch_id, o.user_id, 'email', 'chat_message', 'chat57:cap:' || g, 'sent', now(), '{}'::jsonb
from public.message_outbox o, generate_series(1, 19) g where o.id = (select id from three);
select pg_temp.chk('cap: 20th chat email goes', public.outbox_guard((select id from three)), null::text);
insert into public.message_outbox (business_id, branch_id, user_id, channel, event, idempotency_key, status, claimed_at, payload)
select business_id, branch_id, user_id, 'email', 'chat_message', 'chat57:cap:20', 'sent', now(), '{}'::jsonb
from public.message_outbox where id = (select id from three);
select pg_temp.chk('cap: 21st refused', public.outbox_guard((select id from three)), 'daily_cap');

-- The payload is emptied by every final status, kept while open.
update public.message_outbox set status = 'retry' where id = (select id from three);
select pg_temp.chk('purge: kept on retry',
  (select payload->>'name' from public.message_outbox where id = (select id from three)), 'Alert Three');
create or replace function pg_temp.final_(p_status text) returns text language plpgsql as $$
declare v uuid;
begin
  insert into public.message_outbox (business_id, branch_id, user_id, channel, event, idempotency_key, payload)
  select business_id, branch_id, user_id, 'email', 'chat_message', 'chat57:final:' || p_status, '{"name":"x"}'::jsonb
  from public.message_outbox where id = (select id from three) returning id into v;
  update public.message_outbox set status = p_status where id = v;
  return (select payload::text from public.message_outbox where id = v);
end $$;
select pg_temp.chk('purge: emptied on ' || s, pg_temp.final_(s), '{}')
from unnest(array['sent','dead','skipped','cancelled']) s;

-- 11. Tenant delete cascades.
delete from public.businesses where id = pg_temp.id('biz');
select pg_temp.chk('delete business: chat rows gone',
  pg_temp.msgs() + (select count(*)::int from public.booking_chat_settings where business_id = pg_temp.id('biz'))
  + (select count(*)::int from public.booking_chat_sessions where business_id = pg_temp.id('biz'))
  + (select count(*)::int from public.booking_chat_turns where business_id = pg_temp.id('biz')), 0);

select
  count(*) filter (where pass) as passed,
  count(*) filter (where not pass) as failed,
  count(*) as total,
  coalesce(jsonb_agg(name || ': ' || detail) filter (where not pass), '[]'::jsonb) as failures
from res;

rollback;
