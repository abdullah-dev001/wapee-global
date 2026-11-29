-- Operator alerts (migration 20261129100000): ops_alert_raise / ops_alert_claim / ops_alert_finish.
--
-- HOW TO RUN
--   supabase db query --linked -f supabase/tests/55_ops_alerts.sql
--
-- Plain SQL, everything rolled back. Kinds are prefixed "t55" so real alerts are never touched
-- by the assertions (claim may lock real pending rows inside this transaction; rolled back).
--
-- Covered: new raise queues one row with its stored values; a second raise of the same kind the
-- same day returns false and leaves the original row EXACTLY as it was (one email per kind per
-- day); a different kind and a different day queue separately; bad kinds refused with no row;
-- detail trimmed to 300 and blank -> null; claim -> sending + attempts + lock, a locked row is not
-- claimed twice; finish ok -> sent; finish on a row that is not sending changes nothing; a failed
-- send goes back to pending, and the 5th failure is final; older than a day -> expired; grants
-- (anon / authenticated cannot run any of it or read the table); the cron invoker checks it.

begin;

create temporary table res (n int generated always as identity, name text, pass boolean, detail text) on commit drop;
create or replace function pg_temp.chk(p_name text, p_got anycompatible, p_want anycompatible)
returns void language plpgsql as $$
begin
  insert into res (name, pass, detail)
  values (p_name, p_got::text is not distinct from p_want::text,
          'got ' || coalesce(p_got::text,'<null>') || ' want ' || coalesce(p_want::text,'<null>'));
end; $$;
create or replace function pg_temp.row_of(p_kind text) returns text language sql as $$
  select coalesce((select format('%s|%s|%s|%s|%s', a.id, a.detail, a.status, a.attempts, a.created_at)
                   from public.ops_alerts a where a.kind = p_kind
                     and a.alert_day = (now() at time zone 'utc')::date), '<none>')
$$;

-- 1. Raise ------------------------------------------------------------------
select pg_temp.chk('raise new kind -> true', public.ops_alert_raise('t55:polar_auth', 'polar list subscriptions: 401 invalid_token'), true);
select pg_temp.chk('...stored kind/detail/status/attempts',
  (select format('%s|%s|%s', detail, status, attempts) from public.ops_alerts where kind = 't55:polar_auth'),
  'polar list subscriptions: 401 invalid_token|pending|0');

create temporary table before_row on commit drop as select pg_temp.row_of('t55:polar_auth') as r;
select pg_temp.chk('same kind same day -> false', public.ops_alert_raise('t55:polar_auth', 'a different detail'), false);
select pg_temp.chk('...original row exactly as it was', pg_temp.row_of('t55:polar_auth'), (select r from before_row));
select pg_temp.chk('...still one row for the kind', (select count(*) from public.ops_alerts where kind = 't55:polar_auth'), 1);

select pg_temp.chk('different kind -> true', public.ops_alert_raise('t55:signature', null), true);
select pg_temp.chk('...null detail stored as null', (select detail from public.ops_alerts where kind = 't55:signature'), null::text);

insert into public.ops_alerts (kind, alert_day, created_at, status) values ('t55:yesterday', (now() at time zone 'utc')::date - 1, now() - interval '25 hours', 'sent');
select pg_temp.chk('same kind, new day -> true', public.ops_alert_raise('t55:yesterday', 'again'), true);
select pg_temp.chk('...two rows (one per day)', (select count(*) from public.ops_alerts where kind = 't55:yesterday'), 2);

select pg_temp.chk('bad kind (upper/space) -> false', public.ops_alert_raise('T55 BAD', 'x'), false);
select pg_temp.chk('null kind -> false', public.ops_alert_raise(null, 'x'), false);
select pg_temp.chk('81-char kind -> false', public.ops_alert_raise(repeat('a', 81), 'x'), false);
select pg_temp.chk('...no row for any bad kind', (select count(*) from public.ops_alerts where kind in ('T55 BAD', repeat('a', 81))), 0);

select pg_temp.chk('long detail -> true', public.ops_alert_raise('t55:long', repeat('d', 500)), true);
select pg_temp.chk('...trimmed to 300', (select char_length(detail) from public.ops_alerts where kind = 't55:long'), 300);
select pg_temp.chk('blank detail -> true', public.ops_alert_raise('t55:blank', '   '), true);
select pg_temp.chk('...blank stored as null', (select detail from public.ops_alerts where kind = 't55:blank'), null::text);

-- 2. Claim / finish ---------------------------------------------------------
create temporary table claimed on commit drop as select public.ops_alert_claim(50) as j;
select pg_temp.chk('claim returns the t55 pending rows',
  (select count(*) from jsonb_array_elements((select j from claimed)) e where e ->> 'kind' like 't55:%'), 5);
select pg_temp.chk('...claimed row carries kind/detail/at',
  (select e ->> 'detail' from jsonb_array_elements((select j from claimed)) e where e ->> 'kind' = 't55:polar_auth'),
  'polar list subscriptions: 401 invalid_token');
select pg_temp.chk('...now sending, attempts 1, locked',
  (select format('%s|%s|%s', status, attempts, locked_until > now()) from public.ops_alerts where kind = 't55:polar_auth'),
  'sending|1|t');
select pg_temp.chk('a locked row is not claimed again',
  (select count(*) from jsonb_array_elements(public.ops_alert_claim(50)) e where e ->> 'kind' like 't55:%'), 0);

select public.ops_alert_finish((select id from public.ops_alerts where kind = 't55:polar_auth'), true, null);
select pg_temp.chk('finish ok -> sent, sent_at set, unlocked',
  (select format('%s|%s|%s', status, sent_at is not null, locked_until is null) from public.ops_alerts where kind = 't55:polar_auth'),
  'sent|t|t');
create temporary table sent_row on commit drop as
  select format('%s|%s|%s|%s', status, attempts, sent_at, last_error) as r from public.ops_alerts where kind = 't55:polar_auth';
select public.ops_alert_finish((select id from public.ops_alerts where kind = 't55:polar_auth'), false, 'late failure');
select pg_temp.chk('finish on a row that is not sending changes nothing',
  (select format('%s|%s|%s|%s', status, attempts, sent_at, last_error) from public.ops_alerts where kind = 't55:polar_auth'),
  (select r from sent_row));

select public.ops_alert_finish((select id from public.ops_alerts where kind = 't55:signature'), false, 'rate_limited: slow');
select pg_temp.chk('failed send -> pending again with the error',
  (select format('%s|%s', status, last_error) from public.ops_alerts where kind = 't55:signature'),
  'pending|rate_limited: slow');
update public.ops_alerts set status = 'sending', attempts = 5 where kind = 't55:signature';
select public.ops_alert_finish((select id from public.ops_alerts where kind = 't55:signature'), false, 'still failing');
select pg_temp.chk('5th failure is final', (select status from public.ops_alerts where kind = 't55:signature'), 'failed');

-- 3. Expiry -----------------------------------------------------------------
insert into public.ops_alerts (kind, alert_day, created_at) values ('t55:old', (now() at time zone 'utc')::date - 2, now() - interval '2 days');
select pg_temp.chk('claim never returns an alert older than a day',
  (select count(*) from jsonb_array_elements(public.ops_alert_claim(50)) e where e ->> 'kind' = 't55:old'), 0);
select pg_temp.chk('...it is marked failed/expired',
  (select format('%s|%s', status, last_error) from public.ops_alerts where kind = 't55:old'), 'failed|expired');

-- 4. Grants and wiring -------------------------------------------------------
select pg_temp.chk('anon cannot raise', has_function_privilege('anon', 'public.ops_alert_raise(text,text)', 'execute'), false);
select pg_temp.chk('authenticated cannot raise', has_function_privilege('authenticated', 'public.ops_alert_raise(text,text)', 'execute'), false);
select pg_temp.chk('authenticated cannot claim', has_function_privilege('authenticated', 'public.ops_alert_claim(integer)', 'execute'), false);
select pg_temp.chk('authenticated cannot finish', has_function_privilege('authenticated', 'public.ops_alert_finish(uuid,boolean,text)', 'execute'), false);
select pg_temp.chk('service_role can raise', has_function_privilege('service_role', 'public.ops_alert_raise(text,text)', 'execute'), true);
select pg_temp.chk('anon cannot read the table', has_table_privilege('anon', 'public.ops_alerts', 'select'), false);
select pg_temp.chk('authenticated cannot read the table', has_table_privilege('authenticated', 'public.ops_alerts', 'select'), false);
select pg_temp.chk('RLS on', (select relrowsecurity from pg_class where oid = 'public.ops_alerts'::regclass), true);
select pg_temp.chk('cron invoker wakes for ops alerts',
  position('public.ops_alerts' in pg_get_functiondef('public.invoke_outbox_worker()'::regprocedure)) > 0, true);

select
  count(*) filter (where pass) as passed,
  count(*) filter (where not pass) as failed,
  count(*) as total,
  coalesce(string_agg(n || ' ' || name || ': ' || detail, E'\n' order by n) filter (where not pass), '') as failures
from res;

rollback;
