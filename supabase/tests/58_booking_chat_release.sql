-- Booking chat ready for launch (20261224140000): retention, GDPR export / erase of left messages,
-- and the chat push cap.
--
-- HOW TO RUN
--   supabase db query --linked -f supabase/tests/58_booking_chat_release.sql
--
-- Plain SQL. ROLLS BACK. Asserts STORED rows after every refusal (CLAUDE.md section 5).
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

-- Fixture: businesses A and B, A's receptionist; in A a client with +971501234567.
do $$
declare v_biz uuid; v_b uuid; v_br uuid; v_member uuid; v_client uuid;
begin
  insert into ids values ('owner', pg_temp.new_user('chat58.owner@example.com'));
  insert into ids values ('ownerb', pg_temp.new_user('chat58.ownerb@example.com'));
  insert into ids values ('reception', pg_temp.new_user('chat58.reception@example.com'));

  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('owner'), 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_biz := public.create_business_with_owner('Chat58 A','chat58-a','AE','AED','Asia/Dubai','en',null,'Main');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('ownerb'), 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_b := public.create_business_with_owner('Chat58 B','chat58-b','AE','AED','Asia/Dubai','en',null,'Main');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  insert into ids values ('biz', v_biz), ('bizb', v_b);
  select id into v_br from public.branches where business_id = v_biz;
  insert into ids values ('br', v_br);

  insert into public.business_members (business_id, user_id, status, joined_at)
  values (v_biz, pg_temp.id('reception'), 'active', now()) returning id into v_member;
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('owner'), 'role', 'authenticated')::text, true);
  insert into public.member_role_assignments (member_id, role_id, branch_id)
  values (v_member, (select id from public.roles where business_id is null and key = 'receptionist'), v_br);
  perform set_config('request.jwt.claims', '', true);

  insert into public.clients (business_id, full_name, phone_e164) values (v_biz, 'Sam Client', '+971501234567')
  returning id into v_client;
  insert into ids values ('client', v_client);
  insert into public.booking_chat_settings (business_id, enabled) values (v_biz, true);
  insert into public.booking_chat_messages (business_id, name, phone, message) values
    (v_biz, 'Sam', '+971501234567', 'mine'),
    (v_biz, 'Other', '+971509999999', 'someone else'),
    (v_b, 'Sam', '+971501234567', 'other business');
end $$;

create or replace function pg_temp.texts() returns text language sql as $$
  select coalesce(string_agg(message, ',' order by message), '') from public.booking_chat_messages
  where business_id in (pg_temp.id('biz'), pg_temp.id('bizb'))
$$;
create or replace function pg_temp.export_(p_who text) returns jsonb language sql as $$
  select pg_temp.as_(p_who, format('select public.gdpr_export_client(%L)', pg_temp.id('client')))
$$;
create or replace function pg_temp.erase_(p_who text) returns jsonb language sql as $$
  select pg_temp.as_(p_who, format('select public.gdpr_erase_client(%L)', pg_temp.id('client')))
$$;

-- 1. Export: only this business's messages from this phone.
select pg_temp.chk('export: only the matching message',
  (select string_agg(m->>'message', ',') from jsonb_array_elements(pg_temp.export_('owner')->'chat_messages') m), 'mine');

-- 2. A queued alert for the message.
insert into public.message_outbox (business_id, branch_id, user_id, channel, event, idempotency_key, payload)
select pg_temp.id('biz'), pg_temp.id('br'), pg_temp.id('owner'), 'email', 'chat_message', 'chat58:alert',
       jsonb_build_object('message_id', id, 'name', name)
from public.booking_chat_messages where business_id = pg_temp.id('biz') and message = 'mine';

-- 3. A refused erase leaves everything.
create temporary table before_ on commit drop as select pg_temp.texts() as v;
select pg_temp.chk('erase: receptionist refused', pg_temp.erase_('reception')->>'code', 'not_found');
select pg_temp.chk('erase: other owner refused', pg_temp.erase_('ownerb')->>'code', 'not_found');
select pg_temp.chk('erase refused: messages unchanged', pg_temp.texts(), (select v from before_));
select pg_temp.chk('erase refused: alert kept',
  (select count(*)::int from public.message_outbox where idempotency_key = 'chat58:alert'), 1);

-- 4. Erase removes the matching message and its queued alert, nothing else; twice is safe.
select pg_temp.chk('erase: ok', pg_temp.erase_('owner')->>'ok', 'true');
select pg_temp.chk('erase: only the matching message gone', pg_temp.texts(), 'other business,someone else');
select pg_temp.chk('erase: queued alert gone',
  (select count(*)::int from public.message_outbox where idempotency_key = 'chat58:alert'), 0);
select pg_temp.chk('erase: counted in the audit row',
  (select after->>'chat_messages' from public.audit_logs
   where business_id = pg_temp.id('biz') and action = 'client.erased'), '1');
select pg_temp.chk('erase again: ok', pg_temp.erase_('owner')->>'already_erased', 'true');
select pg_temp.chk('erase again: others kept', pg_temp.texts(), 'other business,someone else');

-- 5. Retention: 90 days after the last message, 12 months after creation.
delete from public.booking_chat_messages where business_id in (pg_temp.id('biz'), pg_temp.id('bizb'));
insert into public.booking_chat_sessions (business_id, token_hash, started_at, last_at)
select pg_temp.id('biz'), repeat(k, 40), now() - interval '200 days', now() - age
from (values ('a', interval '91 days'), ('b', interval '95 days'), ('c', interval '120 days'),
             ('d', interval '89 days'), ('e', interval '1 day')) v(k, age);
insert into public.booking_chat_turns (session_id, business_id, role, body)
select id, business_id, 'customer', left(token_hash, 1) from public.booking_chat_sessions
where business_id = pg_temp.id('biz');
insert into public.booking_chat_messages (business_id, name, phone, message, created_at) values
  (pg_temp.id('biz'), 'x', '+971501234567', 'old1', now() - interval '13 months'),
  (pg_temp.id('biz'), 'x', '+971501234567', 'old2', now() - interval '12 months 1 day'),
  (pg_temp.id('biz'), 'x', '+971501234567', 'keep', now() - interval '11 months');
select pg_temp.chk('cron: daily job scheduled',
  (select schedule from cron.job where jobname = 'booking-chat-cleanup'), '37 3 * * *');
select pg_temp.chk('cleanup: not executable by app roles',
  has_function_privilege('anon', 'public.cleanup_booking_chat(integer)', 'execute')
  or has_function_privilege('authenticated', 'public.cleanup_booking_chat(integer)', 'execute'), false);
select public.cleanup_booking_chat(1);
select pg_temp.chk('cleanup: old sessions and turns gone',
  (select string_agg(body, ',' order by body) from public.booking_chat_turns where business_id = pg_temp.id('biz')), 'd,e');
select pg_temp.chk('cleanup: sessions kept',
  (select count(*)::int from public.booking_chat_sessions where business_id = pg_temp.id('biz')), 2);
select pg_temp.chk('cleanup: old messages gone', pg_temp.texts(), 'keep');
select public.cleanup_booking_chat();
select pg_temp.chk('cleanup twice: same rows',
  (select count(*)::int from public.booking_chat_sessions where business_id = pg_temp.id('biz'))::text || '/' || pg_temp.texts(), '2/keep');

-- 6. Push caps. 50 chat pushes a day; they neither use nor are blocked by the shared 100.
insert into public.push_tokens (user_id, token, platform)
values (pg_temp.id('owner'), 'ExponentPushToken[chat58chat58]', 'android');
insert into public.booking_chat_messages (business_id, name, phone, message)
values (pg_temp.id('biz'), 'Push', '+971507777777', 'push');
create or replace function pg_temp.push(p_key text, p_event text, p_status text default 'pending') returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.message_outbox (business_id, branch_id, user_id, channel, event, idempotency_key, status, claimed_at, payload)
  values (pg_temp.id('biz'), pg_temp.id('br'), pg_temp.id('owner'), 'push', p_event, p_key, p_status,
    case when p_status = 'sent' then now() end,
    case when p_status = 'sent' then '{}'::jsonb else jsonb_build_object('message_id',
      (select id from public.booking_chat_messages where business_id = pg_temp.id('biz') and message = 'push')) end)
  returning id into v;
  return v;
end $$;
create temporary table q on commit drop as
  select pg_temp.push('chat58:q:chat', 'staff_chat_message') as chat,
         pg_temp.push('chat58:q:book', 'staff_new_booking') as book;
select pg_temp.push('chat58:b:' || g, 'staff_new_booking', 'sent') from generate_series(1, 99) g;
select pg_temp.push('chat58:c:' || g, 'staff_chat_message', 'sent') from generate_series(1, 49) g;
select pg_temp.chk('cap: 50th chat push goes', public.outbox_guard((select chat from q)), null::text);
select pg_temp.chk('cap: chat pushes leave the shared cap alone (100th booking push goes)',
  public.outbox_guard((select book from q)), null::text);
select pg_temp.push('chat58:b:100', 'staff_new_booking', 'sent');
select pg_temp.chk('cap: shared cap full blocks bookings', public.outbox_guard((select book from q)), 'daily_cap');
select pg_temp.chk('cap: shared cap full does not block chat', public.outbox_guard((select chat from q)), null::text);
select pg_temp.push('chat58:c:50', 'staff_chat_message', 'sent');
select pg_temp.chk('cap: 51st chat push refused', public.outbox_guard((select chat from q)), 'daily_cap');

-- 7. Tenant delete still cascades.
delete from public.businesses where id = pg_temp.id('biz');
select pg_temp.chk('delete business: chat rows gone',
  (select count(*)::int from public.booking_chat_messages where business_id = pg_temp.id('biz'))
  + (select count(*)::int from public.booking_chat_sessions where business_id = pg_temp.id('biz')), 0);

select
  count(*) filter (where pass) as passed,
  count(*) filter (where not pass) as failed,
  count(*) as total,
  coalesce(jsonb_agg(name || ': ' || detail) filter (where not pass), '[]'::jsonb) as failures
from res;

rollback;
