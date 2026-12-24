-- Booking chat (step 1 of 5): add-on, settings, leave-a-message inbox and the public RPCs.
--
-- The add-on row is inactive: hidden from the landing page and checkout until the last step.
-- WRITES go through DEFINER RPCs only (no INSERT/UPDATE/DELETE policy); the tables grant SELECT to
-- `authenticated` behind RLS and NOTHING to `anon`. The public page never touches a table: Edge
-- Function `booking_chat` calls the two service_role RPCs and maps the result field by field.
-- Booking itself reuses get_booking_page / get_slots / create_booking, unchanged.

insert into public.addons (key, name, price_monthly_minor, price_annual_minor, sort_order, active)
values ('booking_chat', 'Booking chat', 1500, 15000, 7, false);

-- ---------------------------------------------------------------------------
-- FAQ validation (pure, immutable)
-- ---------------------------------------------------------------------------
create or replace function public.booking_chat_faqs_ok(p jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  v_item jsonb;
  v_key text;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return false; end if;
  if jsonb_array_length(p) > 30 then return false; end if;
  for v_item in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(v_item) <> 'object' then return false; end if;
    for v_key in select jsonb_object_keys(v_item) loop
      if v_key not in ('q', 'a') then return false; end if;
    end loop;
    if jsonb_typeof(v_item -> 'q') is distinct from 'string'
       or char_length(btrim(v_item ->> 'q')) = 0 or char_length(v_item ->> 'q') > 200 then
      return false;
    end if;
    if jsonb_typeof(v_item -> 'a') is distinct from 'string'
       or char_length(btrim(v_item ->> 'a')) = 0 or char_length(v_item ->> 'a') > 1000 then
      return false;
    end if;
  end loop;
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.booking_chat_settings (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  enabled boolean not null default false,
  greeting text,
  handover_phone text,
  faqs jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint booking_chat_settings_greeting check (greeting is null or char_length(greeting) <= 300),
  constraint booking_chat_settings_phone
    check (handover_phone is null or handover_phone ~ '^\+[1-9][0-9]{6,14}$'),
  constraint booking_chat_settings_faqs check (public.booking_chat_faqs_ok(faqs))
);

create table public.booking_chat_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  phone text not null,
  message text not null,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint booking_chat_messages_name check (char_length(name) between 1 and 160),
  constraint booking_chat_messages_phone check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  constraint booking_chat_messages_message check (char_length(message) between 1 and 2000),
  constraint booking_chat_messages_status check (status in ('new', 'done'))
);
create index booking_chat_messages_business_idx
  on public.booking_chat_messages (business_id, created_at desc, id);

create trigger booking_chat_settings_set_updated_at before update on public.booking_chat_settings
  for each row execute function public.set_updated_at();
create trigger booking_chat_messages_set_updated_at before update on public.booking_chat_messages
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: SELECT only, for settings.booking. No write policy.
-- ---------------------------------------------------------------------------
alter table public.booking_chat_settings enable row level security;
alter table public.booking_chat_messages enable row level security;

create policy booking_chat_settings_select on public.booking_chat_settings for select to authenticated
  using (public.can(business_id, null, 'settings.booking'));
create policy booking_chat_messages_select on public.booking_chat_messages for select to authenticated
  using (public.can(business_id, null, 'settings.booking'));

revoke all on public.booking_chat_settings, public.booking_chat_messages from anon, authenticated, public;
grant select on public.booking_chat_settings, public.booking_chat_messages to authenticated;

-- ---------------------------------------------------------------------------
-- Owner RPCs
-- ---------------------------------------------------------------------------
create or replace function public.save_booking_chat_settings(
  p_business_id uuid,
  p_enabled boolean,
  p_greeting text,
  p_handover_phone text,
  p_faqs jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_gate jsonb;
  v_greeting text := nullif(btrim(coalesce(p_greeting, '')), '');
  v_phone text := nullif(btrim(coalesce(p_handover_phone, '')), '');
  v_faqs jsonb := coalesce(p_faqs, '[]'::jsonb);
begin
  if p_business_id is null or not public.can(p_business_id, null, 'settings.booking') then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  v_gate := public.feature_gate_error(p_business_id, 'booking_chat');
  if v_gate is not null then return v_gate; end if;

  if p_enabled is null then return jsonb_build_object('ok', false, 'code', 'invalid_input'); end if;
  if char_length(v_greeting) > 300 then
    return jsonb_build_object('ok', false, 'code', 'invalid_greeting');
  end if;
  if v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;
  if not public.booking_chat_faqs_ok(v_faqs) then
    return jsonb_build_object('ok', false, 'code', 'invalid_faqs');
  end if;

  insert into public.booking_chat_settings (business_id, enabled, greeting, handover_phone, faqs)
  values (p_business_id, p_enabled, v_greeting, v_phone, v_faqs)
  on conflict (business_id) do update
    set enabled = excluded.enabled,
        greeting = excluded.greeting,
        handover_phone = excluded.handover_phone,
        faqs = excluded.faqs;

  return jsonb_build_object('ok', true, 'code', 'saved');
end $$;

create or replace function public.set_booking_chat_message_status(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_business uuid;
begin
  select m.business_id into v_business from public.booking_chat_messages m where m.id = p_id;
  -- Another business's id is indistinguishable from one that does not exist.
  if v_business is null or not public.is_member(v_business) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not public.can(v_business, null, 'settings.booking') then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_status is null or p_status not in ('new', 'done') then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;

  update public.booking_chat_messages set status = p_status where id = p_id;
  return jsonb_build_object('ok', true, 'code', 'saved');
end $$;

-- ---------------------------------------------------------------------------
-- Public RPCs (service_role only; called by the booking_chat Edge Function)
-- ---------------------------------------------------------------------------
create or replace function public.get_booking_chat_public(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_settings public.booking_chat_settings%rowtype;
  v_name text;
  v_whatsapp text;
  v_locations jsonb;
begin
  select * into v_settings from public.booking_chat_settings s
  where s.business_id = p_business_id and s.enabled;
  if v_settings.business_id is null
     or not public.business_has_feature(p_business_id, 'booking_chat') then
    return null;
  end if;

  select b.name into v_name from public.businesses b
  where b.id = p_business_id and b.deleted_at is null;
  if v_name is null then return null; end if;

  select sec.content ->> 'whatsapp' into v_whatsapp
  from public.websites w
  join public.website_sections sec
    on sec.website_id = w.id and sec.section_type = 'contact' and sec.deleted_at is null
  where w.business_id = p_business_id and w.deleted_at is null;

  select coalesce(jsonb_agg(jsonb_build_object(
           'name', br.name, 'address', br.address, 'phone', br.phone, 'timezone', br.timezone,
           'hours', (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'day_of_week', h.day_of_week, 'start_minute', h.start_minute,
                      'end_minute', h.end_minute)
                      order by h.day_of_week, h.start_minute), '[]'::jsonb)
             from public.branch_hours h where h.branch_id = br.id))
           order by l.ord), '[]'::jsonb)
  into v_locations
  from jsonb_array_elements(public.get_bookable_branches(p_business_id))
         with ordinality as l(item, ord)
  join public.branches br on br.id = (l.item ->> 'id')::uuid;

  return jsonb_build_object(
    'business_name', v_name,
    'greeting', v_settings.greeting,
    'faqs', v_settings.faqs,
    'handover_phone', coalesce(v_settings.handover_phone, v_whatsapp),
    'locations', v_locations);
end $$;

-- Returns {ok:false,code}, never raises: a raise would roll back the rate-limit counter.
create or replace function public.submit_booking_chat_message(
  p_business_id uuid,
  p_name text,
  p_phone text,
  p_message text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_message text := btrim(coalesce(p_message, ''));
  v_phone text := public.normalise_phone_e164(p_phone);
begin
  if not exists (select 1 from public.booking_chat_settings s
                 where s.business_id = p_business_id and s.enabled)
     or not public.business_has_feature(p_business_id, 'booking_chat') then
    return jsonb_build_object('ok', false, 'code', 'unavailable');
  end if;
  if char_length(v_name) not between 1 and 160 then
    return jsonb_build_object('ok', false, 'code', 'invalid_name');
  end if;
  if v_phone is null or v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;
  if char_length(v_message) not between 1 and 2000 then
    return jsonb_build_object('ok', false, 'code', 'invalid_message');
  end if;

  insert into public.booking_chat_messages (business_id, name, phone, message)
  values (p_business_id, v_name, v_phone, v_message);
  return jsonb_build_object('ok', true, 'code', 'sent');
end $$;

-- ---------------------------------------------------------------------------
-- Grants. Supabase grants EXECUTE to anon by default: revoke explicitly.
-- ---------------------------------------------------------------------------
revoke all on function public.booking_chat_faqs_ok(jsonb) from public, anon, authenticated;
grant execute on function public.booking_chat_faqs_ok(jsonb) to service_role;
revoke all on function public.save_booking_chat_settings(uuid, boolean, text, text, jsonb) from public, anon;
revoke all on function public.set_booking_chat_message_status(uuid, text) from public, anon;
revoke all on function public.get_booking_chat_public(uuid) from public, anon, authenticated;
revoke all on function public.submit_booking_chat_message(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.save_booking_chat_settings(uuid, boolean, text, text, jsonb) to authenticated;
grant execute on function public.set_booking_chat_message_status(uuid, text) to authenticated;
grant execute on function public.get_booking_chat_public(uuid) to service_role;
grant execute on function public.submit_booking_chat_message(uuid, text, text, text) to service_role;

insert into public.rate_limit_rules (endpoint, scope, window_seconds, max_attempts, note) values
  ('booking_chat', 'ip', 60, 60, 'Booking chat bootstrap. Same window as get_booking_page.'),
  ('booking_chat_message', 'ip', 3600, 10, 'Messages left in the booking chat: 10 an hour from one address.'),
  ('booking_chat_message', 'biz', 86400, 60, 'Messages left in the booking chat: 60 a day per business.')
on conflict (endpoint, scope, window_seconds) do nothing;
