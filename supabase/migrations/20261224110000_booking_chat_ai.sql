-- Booking chat (step 2B-1): AI answers. Sessions and turns, the two service_role RPCs and limits.
--
-- The Edge Function `booking_chat_ai` is the only writer. The token is stored hashed; customer text
-- is masked (phones, emails) by the function before it gets here.

create table public.booking_chat_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  token_hash text not null unique,
  started_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  -- Customer messages sent to the AI in this session.
  ai_messages int not null default 0,

  constraint booking_chat_sessions_token check (char_length(token_hash) between 32 and 128),
  constraint booking_chat_sessions_count check (ai_messages >= 0)
);
create index booking_chat_sessions_business_idx
  on public.booking_chat_sessions (business_id, started_at desc);

create table public.booking_chat_turns (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.booking_chat_sessions (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  role text not null,
  body text not null,
  created_at timestamptz not null default now(),

  constraint booking_chat_turns_role check (role in ('customer', 'bot')),
  constraint booking_chat_turns_body check (char_length(body) between 1 and 1000)
);
create index booking_chat_turns_session_idx on public.booking_chat_turns (session_id, created_at);
create index booking_chat_turns_business_idx
  on public.booking_chat_turns (business_id, created_at desc, id);

-- RLS: SELECT only, for settings.booking. No write policy.
alter table public.booking_chat_sessions enable row level security;
alter table public.booking_chat_turns enable row level security;

create policy booking_chat_sessions_select on public.booking_chat_sessions for select to authenticated
  using (public.can(business_id, null, 'settings.booking'));
create policy booking_chat_turns_select on public.booking_chat_turns for select to authenticated
  using (public.can(business_id, null, 'settings.booking'));

revoke all on public.booking_chat_sessions, public.booking_chat_turns from anon, authenticated, public;
grant select on public.booking_chat_sessions, public.booking_chat_turns to authenticated;

-- ---------------------------------------------------------------------------
-- Counts one customer message against the session and the month. Returns {ok:false,code}, never
-- raises: a raise would roll back the rate-limit counter. Every refusal returns before any write.
-- ---------------------------------------------------------------------------
create or replace function public.booking_chat_ai_begin(p_business_id uuid, p_token_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_session public.booking_chat_sessions%rowtype;
  v_month_start timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  v_used int;
  v_limit int;
  v_id uuid;
begin
  if char_length(coalesce(p_token_hash, '')) not between 32 and 128 then
    return jsonb_build_object('ok', false, 'code', 'bad_request');
  end if;
  if not exists (select 1 from public.booking_chat_settings s
                 where s.business_id = p_business_id and s.enabled)
     or not public.business_has_feature(p_business_id, 'booking_chat') then
    return jsonb_build_object('ok', false, 'code', 'unavailable');
  end if;

  -- One at a time per business, so two calls cannot both take the last slot of either limit.
  perform pg_advisory_xact_lock(hashtextextended('booking_chat_ai:' || p_business_id::text, 0));

  select * into v_session from public.booking_chat_sessions s where s.token_hash = p_token_hash;

  if v_session.id is not null then
    if v_session.business_id <> p_business_id then
      return jsonb_build_object('ok', false, 'code', 'bad_request');
    end if;
    if v_session.ai_messages >= 20 then
      return jsonb_build_object('ok', false, 'code', 'session_limit');
    end if;
    update public.booking_chat_sessions
    set ai_messages = ai_messages + 1, last_at = now()
    where id = v_session.id;
    return jsonb_build_object('ok', true, 'code', 'ok', 'session_id', v_session.id);
  end if;

  select case when sub.status = 'trialing' then 50 else 300 end into v_limit
  from public.business_subscriptions sub where sub.business_id = p_business_id;

  select count(*) into v_used from public.booking_chat_sessions s
  where s.business_id = p_business_id and s.started_at >= v_month_start;
  if v_used >= coalesce(v_limit, 50) then
    return jsonb_build_object('ok', false, 'code', 'monthly_limit');
  end if;

  insert into public.booking_chat_sessions (business_id, token_hash, ai_messages)
  values (p_business_id, p_token_hash, 1)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'code', 'ok', 'session_id', v_id);
end $$;

-- Stores the exchange. p_bot is null or empty when the model gave no answer.
create or replace function public.booking_chat_ai_save(p_session_id uuid, p_customer text, p_bot text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid;
  v_customer text := left(btrim(coalesce(p_customer, '')), 1000);
  v_bot text := left(btrim(coalesce(p_bot, '')), 1000);
begin
  select s.business_id into v_business from public.booking_chat_sessions s where s.id = p_session_id;
  if v_business is null then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if v_customer = '' then return jsonb_build_object('ok', false, 'code', 'invalid_input'); end if;

  insert into public.booking_chat_turns (session_id, business_id, role, body, created_at)
  values (p_session_id, v_business, 'customer', v_customer, clock_timestamp());
  if v_bot <> '' then
    insert into public.booking_chat_turns (session_id, business_id, role, body, created_at)
    values (p_session_id, v_business, 'bot', v_bot, clock_timestamp());
  end if;
  return jsonb_build_object('ok', true, 'code', 'saved');
end $$;

revoke all on function public.booking_chat_ai_begin(uuid, text) from public, anon, authenticated;
revoke all on function public.booking_chat_ai_save(uuid, text, text) from public, anon, authenticated;
grant execute on function public.booking_chat_ai_begin(uuid, text) to service_role;
grant execute on function public.booking_chat_ai_save(uuid, text, text) to service_role;

insert into public.rate_limit_rules (endpoint, scope, window_seconds, max_attempts, note) values
  ('booking_chat_ai', 'ip', 60, 15, 'AI answers: 15 a minute from one address.'),
  ('booking_chat_ai', 'ip', 3600, 120, 'AI answers: 120 an hour from one address.'),
  ('booking_chat_ai', 'biz', 86400, 1500, 'AI answers: 1500 a day per business.')
on conflict (endpoint, scope, window_seconds) do nothing;
